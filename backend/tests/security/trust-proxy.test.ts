// Per-IP quotas key on req.ip, which depends on TRUST_PROXY: with `false` the
// socket address is used and X-Forwarded-For is ignored; with a hop count the
// address added by the trusted proxy (the last X-Forwarded-For entry) is used.
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_PASSWORD } from '../helpers/auth.js';
import { buildTestApp } from '../helpers/testApp.js';
import { createTestPrisma, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
const LIMIT = 2;
let counter = 0;

function register(app: Express, forwardedFor: string) {
  counter += 1;
  return request(app)
    .post('/api/v1/auth/register')
    .set('X-Forwarded-For', forwardedFor)
    .send({ email: `proxy${String(counter)}@example.test`, displayName: `Proxy ${String(counter)}`, password: TEST_PASSWORD });
}

function appWith(trustProxy: string): Express {
  return buildTestApp({ prisma, env: { TRUST_PROXY: trustProxy }, quotas: { registerPerIp: LIMIT } }).app;
}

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

describe('TRUST_PROXY and the registration quota', () => {
  it('false: a spoofed X-Forwarded-For is ignored, every request counts for the socket address', async () => {
    const app = appWith('false');
    for (let i = 0; i < LIMIT; i += 1) expect((await register(app, `203.0.113.${String(i + 1)}`)).status).toBe(201);
    expect((await register(app, '198.51.100.9')).status).toBe(429);
    expect((await register(app, '198.51.100.10, 198.51.100.11')).status).toBe(429);
  });

  it('1: the quota keys on the last forwarded address, earlier entries are ignored', async () => {
    const app = appWith('1');
    for (let i = 0; i < LIMIT; i += 1) expect((await register(app, '198.51.100.1')).status).toBe(201);
    // Same client behind the proxy, with a forged first entry: still limited.
    expect((await register(app, '203.0.113.50, 198.51.100.1')).status).toBe(429);
    // Another client address added by the proxy has its own budget.
    expect((await register(app, '198.51.100.2')).status).toBe(201);
    expect((await register(app, '198.51.100.1, 198.51.100.2')).status).toBe(201);
    expect((await register(app, '198.51.100.2')).status).toBe(429);
  });
});
