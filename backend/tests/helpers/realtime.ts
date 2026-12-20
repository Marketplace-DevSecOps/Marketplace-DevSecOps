// Live HTTP + Socket.IO server for the realtime tests (integration and security).
// Built like src/server.ts: one SessionEvents and one Messaging shared by
// createApp (REST) and createRealtime (Socket.IO), on 127.0.0.1 with an
// ephemeral port. Start one per test so each test gets a fresh quota store.
// These tests need the test database: keep them out of tests/realtime/ (Anas's
// DB-free suite run by vitest.realtime.config.ts).
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Writable } from 'node:stream';
import type { Express } from 'express';
import { io as connect, type ManagerOptions, type Socket, type SocketOptions } from 'socket.io-client';
import { createApp } from '../../src/app/createApp.js';
import { createMessaging, type Messaging } from '../../src/app/messaging.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { parseConfig, type Config } from '../../src/infrastructure/config.js';
import { createLogger } from '../../src/infrastructure/logger.js';
import type { QuotaLimits } from '../../src/middlewares/quotas.js';
import { createSessionEvents, type SessionEvents } from '../../src/modules/auth/session-events.js';
import type { MediaStorage } from '../../src/modules/media/media.storage.js';
import type { MessageQuotaOptions } from '../../src/modules/messages/messages.quota.js';
import type { SocketAck } from '../../src/modules/realtime/messaging.socket.js';
import { createRealtime, type Realtime } from '../../src/modules/realtime/realtime.js';
import { RELAXED_QUOTAS, TEST_ENV } from './testApp.js';

export interface TestServerOptions {
  prisma: PrismaClient;
  /** Exact additional local origins for a real browser integration harness. */
  browserOrigins?: readonly string[];
  /** When true, logs are captured in memory instead of being discarded. */
  captureLogs?: boolean;
  /** Quota limits and clock of the shared Messaging. */
  quota?: MessageQuotaOptions;
  /** Abuse quota limits of the REST app; defaults to RELAXED_QUOTAS, `{}` gives the production limits. */
  quotas?: Partial<QuotaLimits>;
  /** Picture storage (in-memory fake); omitted: pictures disabled (503). */
  media?: MediaStorage | null;
}

export interface TestServer {
  /** Base URL, e.g. http://127.0.0.1:54321 (Socket.IO path /socket.io). */
  url: string;
  /** The Express app behind the server, for Supertest REST calls on the same services. */
  app: Express;
  /** The Socket.IO server, to inspect server-side sockets. */
  io: Realtime['io'];
  config: Config;
  messaging: Messaging;
  sessionEvents: SessionEvents;
  logs: () => string;
  /** Disconnects the clients opened by connectSocket, then closes Socket.IO and the HTTP server. */
  close: () => Promise<void>;
}

const openClients = new Set<Socket>();

export async function startTestServer({
  prisma,
  browserOrigins = [],
  captureLogs = false,
  quota,
  quotas = RELAXED_QUOTAS,
  media,
}: TestServerOptions): Promise<TestServer> {
  const config = parseConfig({ ...TEST_ENV, CORS_ORIGINS: [TEST_ENV.CORS_ORIGINS, ...browserOrigins].join(','),
    ...(captureLogs ? { LOG_LEVEL: 'info' } : {}) });
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      lines.push(chunk.toString());
      callback();
    },
  });
  const logger = createLogger(config, stream);
  const sessionEvents = createSessionEvents({ logger });
  const messaging = createMessaging(prisma, { logger, ...(quota ? { quota } : {}) });
  const app = createApp({ config, logger, prisma, sessionEvents, messaging, quotas, ...(media !== undefined ? { media } : {}) });
  const httpServer = createServer(app);
  const realtime = createRealtime(httpServer, { config, prisma, sessionEvents, messaging });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = httpServer.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${String(port)}`,
    app,
    io: realtime.io,
    config,
    messaging,
    sessionEvents,
    logs: () => lines.join(''),
    async close() {
      for (const socket of openClients) socket.disconnect();
      openClients.clear();
      const closing = realtime.close();
      httpServer.closeAllConnections();
      await closing;
    },
  };
}

export type ClientOptions = Partial<ManagerOptions & SocketOptions>;

/**
 * Opens a Socket.IO client the way the mobile app does (websocket, token in
 * `auth.accessToken`, no reconnection). Resolves on `connect`, rejects with
 * the `connect_error` (its `data` carries the ErrorBody).
 */
export function connectSocket(url: string, accessToken: string | undefined, options: ClientOptions = {}): Promise<Socket> {
  const socket = connect(url, {
    forceNew: true,
    reconnection: false,
    transports: ['websocket'],
    ...(accessToken === undefined ? {} : { auth: { accessToken } }),
    ...options,
  });
  openClients.add(socket);
  return new Promise<Socket>((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

/** Emits `event` and waits (3 s at most) for the server acknowledgement. */
export function ack(socket: Socket, event: string, payload: unknown): Promise<SocketAck> {
  return socket.timeout(3000).emitWithAck(event, payload) as Promise<SocketAck>;
}

/** Resolves with the first payload of `event`; rejects after `ms`. */
export function waitForEvent<T = unknown>(socket: Socket, event: string, ms = 3000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, listener);
      reject(new Error(`no ${event} within ${String(ms)} ms`));
    }, ms);
    const listener = (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    };
    socket.once(event, listener);
  });
}

/** Resolves with the disconnect reason (immediately if already disconnected); rejects after `ms`. */
export function waitForDisconnect(socket: Socket, ms = 3000): Promise<string> {
  if (!socket.connected) return Promise.resolve('already disconnected');
  return waitForEvent<string>(socket, 'disconnect', ms);
}

/** Resolves if `event` is not received within `ms`; rejects as soon as it is. */
export function expectNoEvent(socket: Socket, event: string, ms = 300): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const listener = () => {
      clearTimeout(timer);
      reject(new Error(`unexpected ${event}`));
    };
    const timer = setTimeout(() => {
      socket.off(event, listener);
      resolve();
    }, ms);
    socket.once(event, listener);
  });
}

/** Records every payload of `event` received by `socket` from now on. */
export function recordEvents<T = unknown>(socket: Socket, event: string): T[] {
  const received: T[] = [];
  socket.on(event, (payload: T) => received.push(payload));
  return received;
}
