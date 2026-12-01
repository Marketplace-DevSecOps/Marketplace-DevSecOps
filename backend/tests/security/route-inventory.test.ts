// OWASP API9 (improper inventory): every mounted route is documented in
// openapi.yaml and every documented operation is mounted; the Socket.IO events
// match tests/security/realtime-events.ts, which must equal the Events table of
// docs/backend/realtime-contract.md. That last check needs the monorepo docs/
// tree, which the CI container (built from ./backend) does not have.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { createApiRouter } from '../../src/app/routes.js';
import { createMessaging } from '../../src/app/messaging.js';
import { parseConfig } from '../../src/infrastructure/config.js';
import { createSessionEvents } from '../../src/modules/auth/session-events.js';
import { signIn } from '../helpers/products.js';
import { connectSocket, startTestServer, type TestServer } from '../helpers/realtime.js';
import { listApiRoutes, nestedRouterLayers } from '../helpers/routes.js';
import { buildTestApp, TEST_ENV } from '../helpers/testApp.js';
import { createTestPrisma, truncateAll } from '../helpers/testDb.js';
import { CLIENT_TO_SERVER_EVENTS, SERVER_TO_CLIENT_EVENTS } from './realtime-events.js';

const SPEC_URL = new URL('../../src/contracts/openapi.yaml', import.meta.url);
const REALTIME_CONTRACT_URL = new URL('../../../docs/backend/realtime-contract.md', import.meta.url);
const REALTIME_DIR_URL = new URL('../../src/modules/realtime/', import.meta.url);
// Keyed on the docs/backend/ directory, so a missing contract in a full checkout still fails.
const HAS_DOCS = existsSync(new URL('../../../docs/backend/', import.meta.url));
if (!HAS_DOCS) {
  process.stderr.write(
    '[route-inventory] docs/backend/ not found (no docs/ tree): ' +
      'the realtime-events.ts vs realtime-contract.md check is SKIPPED; run it from a full checkout.\n',
  );
}
const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

type Spec = { paths: Record<string, Partial<Record<(typeof METHODS)[number], unknown>>> };

/** `METHOD /path` of every operation in openapi.yaml (same walk as tests/unit/openapi.test.ts). */
function documentedOperations(): string[] {
  const spec = parse(readFileSync(SPEC_URL, 'utf8')) as Spec;
  return Object.entries(spec.paths).flatMap(([path, item]) =>
    METHODS.flatMap((method) => (item[method] ? [`${method.toUpperCase()} ${path}`] : [])),
  );
}

/** Event names of the realtime contract's Events table for one direction. */
function contractEvents(direction: 'client → server' | 'server → client'): string[] {
  const rows = readFileSync(REALTIME_CONTRACT_URL, 'utf8').split(/\r?\n/);
  const events: string[] = [];
  for (const row of rows) {
    const match = /^\| `([a-z]+:[a-z]+)` \| ([^|]+?) \|/.exec(row);
    if (match?.[1] !== undefined && match[2] === direction) events.push(match[1]);
  }
  return events.sort();
}

/** Event names the realtime sources emit to clients (read only, Anas's file included). */
function emittedEvents(): string[] {
  const names = new Set<string>();
  for (const file of readdirSync(REALTIME_DIR_URL).filter((name) => name.endsWith('.ts'))) {
    const source = readFileSync(new URL(file, REALTIME_DIR_URL), 'utf8');
    for (const match of source.matchAll(/\.emit\('([a-z]+:[a-z]+)'/g)) {
      if (match[1] !== undefined) names.add(match[1]);
    }
  }
  return [...names].sort();
}

const prisma = createTestPrisma();

beforeAll(async () => {
  await prisma.$connect();
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('REST routes vs openapi.yaml', () => {
  // Built like createApp does; no query runs while the router is only inspected.
  const router = createApiRouter({
    prisma,
    config: parseConfig(TEST_ENV),
    sessionEvents: createSessionEvents(),
    messaging: createMessaging(prisma),
  });

  it('the app mounts a single nested router, at /api/v1, and no route of its own', () => {
    const { app } = buildTestApp();
    expect(nestedRouterLayers(app.router)).toEqual([{ rawPath: '/api/v1' }]);
    expect(listApiRoutes(app.router).every((route) => route.includes(' /api/v1/'))).toBe(true);
  });

  it('every mounted route is documented and every documented operation is mounted', () => {
    const mounted = listApiRoutes(router);
    const documented = documentedOperations();
    expect(mounted.length).toBeGreaterThan(0);
    expect(new Set(mounted).size).toBe(mounted.length);
    const undocumented = mounted.filter((route) => !documented.includes(route)).sort();
    const missing = documented.filter((route) => !mounted.includes(route)).sort();
    expect({ undocumented, missing }).toEqual({ undocumented: [], missing: [] });
    expect([...mounted].sort()).toEqual([...documented].sort());
  });

  it('the walk sees a stray route added to the API router (it would be reported as undocumented)', () => {
    const { app } = buildTestApp({
      extendApiRouter: (api) => {
        api.get('/debug/:token', (_req, res) => {
          res.end();
        });
      },
    });
    const routes = listApiRoutes(app.router);
    expect(routes).toContain('GET /api/v1/debug/{token}');
    expect(documentedOperations()).not.toContain('GET /debug/{token}');
  });
});

describe('Socket.IO events vs docs/backend/realtime-contract.md', () => {
  let server: TestServer | undefined;

  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  it('client → server events equal the handlers registered on a connected socket', async () => {
    await truncateAll(prisma);
    server = await startTestServer({ prisma });
    const member = await signIn(server.app);
    const client = await connectSocket(server.url, member.accessToken);
    const serverSocket = server.io.sockets.sockets.get(String(client.id));
    expect(serverSocket).toBeDefined();
    // Reserved Socket.IO events: `disconnect` (cleanup in messaging.socket.ts) and
    // `error` (no-op listener added by the socket.io library itself) are not client events.
    const reserved = new Set(['disconnect', 'disconnecting', 'error']);
    const handled = (serverSocket?.eventNames() ?? [])
      .map(String)
      .filter((name) => !reserved.has(name))
      .sort();
    expect(handled).toEqual([...CLIENT_TO_SERVER_EVENTS].sort());
  });

  it('server → client events equal the events emitted by src/modules/realtime', () => {
    expect(emittedEvents()).toEqual([...SERVER_TO_CLIENT_EVENTS].sort());
  });

  it.skipIf(!HAS_DOCS)('realtime-events.ts equals the Events table of the contract', () => {
    const clientToServer = contractEvents('client → server');
    const serverToClient = contractEvents('server → client');
    expect(clientToServer.length).toBeGreaterThan(0);
    expect(serverToClient.length).toBeGreaterThan(0);
    expect({ clientToServer, serverToClient }).toEqual({
      clientToServer: [...CLIENT_TO_SERVER_EVENTS].sort(),
      serverToClient: [...SERVER_TO_CLIENT_EVENTS].sort(),
    });
  });
});
