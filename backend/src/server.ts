import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createApp } from './app/createApp.js';
import { createMessaging } from './app/messaging.js';
import { ConfigError, parseConfig, type Config } from './infrastructure/config.js';
import { createLogger } from './infrastructure/logger.js';
import { getPrisma } from './infrastructure/prisma.js';
import { createSessionEvents } from './modules/auth/session-events.js';
import { createRealtime } from './modules/realtime/realtime.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

function loadConfigOrExit(): Config {
  if (existsSync('.env')) process.loadEnvFile('.env');
  try {
    return parseConfig(process.env);
  } catch (err) {
    if (err instanceof ConfigError) {
      process.stderr.write(`${err.message}\n`);
      process.exit(1);
    }
    throw err;
  }
}

const config = loadConfigOrExit();
const logger = createLogger(config);
// One instance of each, shared by REST (createApp) and Socket.IO (createRealtime).
const prisma = getPrisma(config);
const sessionEvents = createSessionEvents({ logger });
const messaging = createMessaging(prisma, { logger });
const app = createAppOrExit();

/** ASSISTANT_MODE=provider without a registered adapter is a configuration error, like an invalid env. */
function createAppOrExit(): ReturnType<typeof createApp> {
  try {
    return createApp({ config, logger, prisma, sessionEvents, messaging });
  } catch (err) {
    if (err instanceof ConfigError) {
      process.stderr.write(`${err.message}\n`);
      process.exit(1);
    }
    throw err;
  }
}

const server = createServer(app);
const realtime = createRealtime(server, { config, prisma, sessionEvents, messaging });

server.listen(config.PORT, () => {
  logger.info({ port: config.PORT, env: config.NODE_ENV }, 'server listening');
});

server.on('error', (err) => {
  logger.fatal({ err }, 'server failed to start');
  process.exit(1);
});

let shuttingDown = false;

function shutdown(signal: NodeJS.Signals): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');

  const forceExit = setTimeout(() => {
    logger.error('graceful shutdown timed out, closing remaining connections');
    server.closeAllConnections();
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExit.unref();

  // Disconnects the sockets, then closes the HTTP server (Socket.IO closes the server it is attached to).
  realtime.close().then(
    () => {
      logger.info('server closed');
      process.exit(0);
    },
    (err: unknown) => {
      logger.error({ err }, 'error during shutdown');
      process.exit(1);
    },
  );
  server.closeIdleConnections();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
