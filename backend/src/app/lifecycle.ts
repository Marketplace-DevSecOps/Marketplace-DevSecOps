import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Logger } from 'pino';
import type { PrismaClient } from '../generated/prisma/client.js';
import type { Config } from '../infrastructure/config.js';
import { createSessionEvents } from '../modules/auth/session-events.js';
import { createRealtime } from '../modules/realtime/realtime.js';
import { createApp } from './createApp.js';
import { createMessaging } from './messaging.js';

/** Time given to in-flight requests after a shutdown signal before connections are cut. */
export const SHUTDOWN_TIMEOUT_MS = 10_000;

export interface StartServerOptions {
  config: Config;
  logger: Logger;
  prisma: PrismaClient;
  /** Address to bind; all interfaces when omitted (tests bind 127.0.0.1). */
  host?: string;
  /** Overrides SHUTDOWN_TIMEOUT_MS (tests only). */
  shutdownTimeoutMs?: number;
}

export interface RunningServer {
  server: Server;
  /** Port actually bound. */
  port: number;
  /**
   * Stops accepting connections, disconnects the Socket.IO clients, lets
   * in-flight requests finish, then disconnects Prisma (last, once nothing can
   * query it). Resolves with the exit code: 0, or 1 on error or when the
   * timeout cut the remaining connections. Later calls return the same promise.
   */
  shutdown(signal: NodeJS.Signals): Promise<number>;
}

/**
 * Builds the REST app and the Socket.IO layer on one HTTP server, sharing one
 * SessionEvents and one Messaging, and listens on `config.PORT`.
 * Rejects with createApp's ConfigError or the listen error.
 */
export async function startServer({
  config,
  logger,
  prisma,
  host,
  shutdownTimeoutMs = SHUTDOWN_TIMEOUT_MS,
}: StartServerOptions): Promise<RunningServer> {
  // One instance of each, shared by REST (createApp) and Socket.IO (createRealtime).
  const sessionEvents = createSessionEvents({ logger });
  const messaging = createMessaging(prisma, { logger, quota: { multiplier: config.QUOTA_MULTIPLIER } });
  const app = createApp({ config, logger, prisma, sessionEvents, messaging });
  const server = createServer(app);
  const realtime = createRealtime(server, { config, prisma, sessionEvents, messaging });

  await new Promise<void>((resolve, reject) => {
    const onError = (err: Error) => reject(err);
    server.once('error', onError);
    server.listen({ port: config.PORT, ...(host === undefined ? {} : { host }) }, () => {
      server.off('error', onError);
      resolve();
    });
  });
  const { port } = server.address() as AddressInfo;
  logger.info({ port, env: config.NODE_ENV }, 'server listening');

  let closing: Promise<number> | undefined;
  function shutdown(signal: NodeJS.Signals): Promise<number> {
    closing ??= new Promise<number>((resolve) => {
      logger.info({ signal }, 'shutting down');
      const forceExit = setTimeout(() => {
        logger.error('graceful shutdown timed out, closing remaining connections');
        server.closeAllConnections();
        resolve(1);
      }, shutdownTimeoutMs);
      forceExit.unref();

      // Disconnects the sockets, then closes the HTTP server (Socket.IO closes the
      // server it is attached to): new connections are refused, in-flight requests finish.
      const closed = realtime.close();
      server.closeIdleConnections();
      closed
        .then(() => prisma.$disconnect())
        .then(
          () => {
            clearTimeout(forceExit);
            logger.info('server closed');
            resolve(0);
          },
          (err: unknown) => {
            clearTimeout(forceExit);
            logger.error({ err }, 'error during shutdown');
            resolve(1);
          },
        );
    });
    return closing;
  }

  return { server, port, shutdown };
}

/**
 * Runs `running.shutdown` on the first SIGTERM or SIGINT, then calls `exit`
 * with its code. A second signal during shutdown is ignored. Returns a
 * function that removes the handlers.
 */
export function installShutdownHandlers(
  running: Pick<RunningServer, 'shutdown'>,
  logger: Pick<Logger, 'info'>,
  exit: (code: number) => void = (code) => process.exit(code),
): () => void {
  let started = false;
  const onSignal = (signal: NodeJS.Signals) => {
    if (started) {
      logger.info({ signal }, 'shutdown already in progress');
      return;
    }
    started = true;
    void running.shutdown(signal).then(exit);
  };
  process.on('SIGTERM', onSignal);
  process.on('SIGINT', onSignal);
  return () => {
    process.off('SIGTERM', onSignal);
    process.off('SIGINT', onSignal);
  };
}
