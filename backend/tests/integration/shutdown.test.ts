// Graceful shutdown (src/app/lifecycle.ts): on SIGTERM/SIGINT new connections
// are refused, Socket.IO clients are disconnected, the in-flight request
// finishes, Prisma is disconnected last and the exit code is 0.
// In-process, then in a child process. Windows cannot deliver a real signal to
// a child (D10): the child test sends the signal name over IPC and the child
// emits it; the real-signal test against src/server.ts runs on POSIX only (CI).
import { fork, spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { connect, createServer, type AddressInfo } from 'node:net';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { startServer } from '../../src/app/lifecycle.js';
import { parseConfig } from '../../src/infrastructure/config.js';
import { createLogger } from '../../src/infrastructure/logger.js';
import { createSessionsRepository } from '../../src/modules/auth/sessions.repository.js';
import { createSessionsService } from '../../src/modules/auth/sessions.service.js';
import { createAccessTokenService } from '../../src/modules/auth/tokens.js';
import { connectSocket, waitForDisconnect } from '../helpers/realtime.js';
import { TEST_ENV } from '../helpers/testApp.js';
import { createTestPrisma, createUser, testDatabaseUrl, truncateAll } from '../helpers/testDb.js';

const BACKEND_DIR = fileURLToPath(new URL('../..', import.meta.url));
const CHILD_FIXTURE = fileURLToPath(new URL('../fixtures/shutdown-child.ts', import.meta.url));
const CHILD_TIMEOUT_MS = 30_000;

/** The owner client used for fixtures and assertions; the servers under test get their own client. */
const prisma = createTestPrisma();

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

/** A port that was free a moment ago (PORT must be 1-65535, so 0 cannot be passed). */
async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

/** Outcome of one TCP connection attempt to 127.0.0.1:port. */
function tryConnect(port: number): Promise<string> {
  return new Promise((resolve) => {
    const socket = connect(port, '127.0.0.1');
    socket.once('connect', () => {
      socket.destroy();
      resolve('connected');
    });
    socket.once('error', (err: NodeJS.ErrnoException) => resolve(err.code ?? 'error'));
  });
}

/** Resolves once a new connection is refused; rejects if it still connects after `ms`. */
async function expectRefusedWithin(port: number, ms: number): Promise<void> {
  const deadline = Date.now() + ms;
  for (;;) {
    const outcome = await tryConnect(port);
    if (outcome === 'ECONNREFUSED') return;
    if (Date.now() > deadline) throw new Error(`new connections still ${outcome} after ${String(ms)} ms`);
    await sleep(25);
  }
}

function registerBody(): { email: string; payload: Buffer } {
  const email = `shutdown-${randomUUID()}@example.test`;
  const payload = Buffer.from(JSON.stringify({ email, displayName: 'Shutdown', password: 'correct-horse-battery-staple' }));
  return { email, payload };
}

/**
 * POST /auth/register with only the first half of the body written: the
 * request is in flight on the server until `finish()` writes the rest.
 * `agent: false` sends `Connection: close`, so the server ends the connection after answering.
 */
function halfWrittenRegister(port: number, payload: Buffer) {
  const req = httpRequest({
    host: '127.0.0.1',
    port,
    method: 'POST',
    path: '/api/v1/auth/register',
    agent: false,
    headers: { 'Content-Type': 'application/json', 'Content-Length': String(payload.length) },
  });
  const response = new Promise<{ status: number; body: string }>((resolve, reject) => {
    req.once('response', (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => (body += chunk));
      res.once('end', () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.once('error', reject);
  });
  const half = Math.floor(payload.length / 2);
  req.write(payload.subarray(0, half));
  return { response, finish: () => req.end(payload.subarray(half)) };
}

function captureLogger(config: { LOG_LEVEL: 'info' }) {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      lines.push(chunk.toString());
      callback();
    },
  });
  return { logger: createLogger(config, stream), logs: () => lines.join('') };
}

describe('graceful shutdown in process', { timeout: 20_000 }, () => {
  it('refuses new connections, disconnects sockets, finishes the in-flight request, then disconnects Prisma', async () => {
    const port = await freePort();
    const config = parseConfig({ ...TEST_ENV, PORT: String(port), LOG_LEVEL: 'info' });
    const { logger, logs } = captureLogger({ LOG_LEVEL: 'info' });
    const serverPrisma = createTestPrisma();
    const disconnect = vi.spyOn(serverPrisma, '$disconnect');
    const running = await startServer({ config, logger, prisma: serverPrisma, host: '127.0.0.1' });
    expect(running.port).toBe(port);

    // A live Socket.IO client with a real session.
    const user = await createUser(prisma);
    const { session } = await createSessionsService(createSessionsRepository(prisma)).createSession(user.id);
    const { token } = await createAccessTokenService(config).sign({ userId: user.id, sessionId: session.id });
    const socket = await connectSocket(`http://127.0.0.1:${String(port)}`, token);

    // An in-flight request: headers received, body half written.
    const { email, payload } = registerBody();
    const received = new Promise<void>((resolve) => running.server.once('request', () => resolve()));
    const inFlight = halfWrittenRegister(port, payload);
    await received;

    const started = Date.now();
    const closing = running.shutdown('SIGTERM');
    const disconnected = waitForDisconnect(socket);
    await expectRefusedWithin(port, 1_000);
    expect(Date.now() - started).toBeLessThan(1_000);
    await disconnected;
    expect(socket.connected).toBe(false);
    expect(disconnect).not.toHaveBeenCalled();

    inFlight.finish();
    const res = await inFlight.response;
    expect(res.status).toBe(201);
    expect(await prisma.user.count({ where: { email } })).toBe(1);

    expect(await closing).toBe(0);
    expect(running.shutdown('SIGINT')).toBe(closing);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(logs()).toContain('"msg":"shutting down"');
    expect(logs()).toContain('"msg":"server closed"');
  });
});

interface Child {
  child: ChildProcess;
  stdout: () => string;
  exited: Promise<number | null>;
}

function watch(child: ChildProcess): Child {
  let out = '';
  child.stdout?.setEncoding('utf8');
  child.stdout?.on('data', (chunk: string) => (out += chunk));
  child.stderr?.resume();
  const exited = new Promise<number | null>((resolve) => child.once('exit', (code) => resolve(code)));
  const timer = setTimeout(() => child.kill('SIGKILL'), CHILD_TIMEOUT_MS);
  timer.unref();
  void exited.then(() => clearTimeout(timer));
  return { child, stdout: () => out, exited };
}

async function waitForStdout(watched: Child, text: string, ms = 20_000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!watched.stdout().includes(text)) {
    if (Date.now() > deadline) throw new Error(`child did not log "${text}"`);
    await sleep(50);
  }
}

function childEnv(port: number): NodeJS.ProcessEnv {
  return { ...process.env, ...TEST_ENV, DATABASE_URL_TEST: testDatabaseUrl(), PORT: String(port), LOG_LEVEL: 'info' };
}

describe('graceful shutdown in a child process', { timeout: 40_000 }, () => {
  it.each(['SIGTERM', 'SIGINT'] as const)(
    '%s (via IPC): in-flight request answered, new connections refused, exit code 0',
    async (signal) => {
      const port = await freePort();
      const watched = watch(
        fork(CHILD_FIXTURE, [], {
          cwd: BACKEND_DIR,
          execArgv: ['--import', 'tsx'],
          env: childEnv(port),
          stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
        }),
      );
      await waitForStdout(watched, '"msg":"server listening"');

      const { email, payload } = registerBody();
      const received = new Promise<void>((resolve) =>
        watched.child.on('message', (message) => {
          if (message === 'request') resolve();
        }),
      );
      const inFlight = halfWrittenRegister(port, payload);
      await received;

      watched.child.send(signal);
      await waitForStdout(watched, '"msg":"shutting down"');
      await expectRefusedWithin(port, 1_000);
      // A second signal during shutdown is ignored (no second shutdown, no early exit).
      watched.child.send(signal);
      await waitForStdout(watched, '"msg":"shutdown already in progress"');

      inFlight.finish();
      expect((await inFlight.response).status).toBe(201);
      expect(await watched.exited).toBe(0);
      expect(watched.stdout().split('"msg":"shutting down"')).toHaveLength(2);
      expect(watched.stdout()).toContain(`"signal":"${signal}"`);
      expect(watched.stdout()).toContain('"msg":"server closed"');
      expect(await prisma.user.count({ where: { email } })).toBe(1);
    },
  );

  // Real signal to src/server.ts itself: not deliverable on Windows (exercised in CI on Linux).
  it.runIf(process.platform !== 'win32')('real SIGTERM to src/server.ts: same guarantees, exit code 0', async () => {
    const port = await freePort();
    const watched = watch(
      spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
        cwd: BACKEND_DIR,
        env: childEnv(port),
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    );
    await waitForStdout(watched, '"msg":"server listening"');

    const { email, payload } = registerBody();
    const inFlight = halfWrittenRegister(port, payload);
    await sleep(300);

    watched.child.kill('SIGTERM');
    await waitForStdout(watched, '"msg":"shutting down"');
    await expectRefusedWithin(port, 1_000);

    inFlight.finish();
    expect((await inFlight.response).status).toBe(201);
    expect(await watched.exited).toBe(0);
    expect(watched.stdout()).toContain('"msg":"server closed"');
    expect(await prisma.user.count({ where: { email } })).toBe(1);
  });
});
