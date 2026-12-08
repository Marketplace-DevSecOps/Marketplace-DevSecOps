// Resilience: with the database unreachable, /health still answers (liveness,
// no DB query) and every data route answers a neutral 503 SERVICE_UNAVAILABLE
// instead of a 500 or a hang. Observed when this test was written: the pg
// adapter raises PrismaClientKnownRequestError with code P1001 for a refused
// 127.0.0.1 connection and with code ECONNREFUSED for `localhost`; both are covered.
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { parseConfig } from '../../src/infrastructure/config.js';
import { createAccessTokenService } from '../../src/modules/auth/tokens.js';
import { buildTestApp, TEST_ENV } from '../helpers/testApp.js';
import { createTestPrisma, testDatabaseUrl } from '../helpers/testDb.js';

/** The test database URL on `host` with port 1: nothing listens there, connections are refused. */
function unreachableUrl(host: string): string {
  const url = new URL(testDatabaseUrl());
  url.hostname = host;
  url.port = '1';
  return url.toString();
}

const URL_PASSWORD = decodeURIComponent(new URL(testDatabaseUrl()).password);
const UUID = '7d0f2b4e-0c5a-4f7e-9b1d-2a3c4d5e6f70';
const DEADLINE_MS = 7_000;
const tokens = createAccessTokenService(parseConfig(TEST_ENV));

function expectNeutral503(res: request.Response): void {
  expect(res.status).toBe(503);
  expect(res.headers['cache-control']).toBe('no-store');
  expect(Object.keys(res.body as object)).toEqual(['error']);
  expect(Object.keys(res.body.error as object).sort()).toEqual(['code', 'correlationId', 'message']);
  expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
  for (const leak of ['prisma', 'Prisma', '127.0.0.1', 'localhost', 'ECONNREFUSED', 'P1001', 'stack']) {
    expect(res.text).not.toContain(leak);
  }
}

describe.each(['127.0.0.1', 'localhost'])('database unreachable (%s)', (host) => {
  const prisma = createTestPrisma(unreachableUrl(host));
  const { app, logs } = buildTestApp({ prisma, captureLogs: true });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('keeps /health a 200 liveness probe with the minimal body', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  const cases: [string, () => PromiseLike<request.Response>][] = [
    ['GET /products', () => request(app).get('/api/v1/products')],
    ['GET /categories', () => request(app).get('/api/v1/categories')],
    ['GET /products/:id', () => request(app).get(`/api/v1/products/${UUID}`)],
    [
      'POST /auth/register',
      () =>
        request(app)
          .post('/api/v1/auth/register')
          .send({ email: 'outage@example.test', displayName: 'Outage', password: 'correct-horse-battery-staple' }),
    ],
    [
      'POST /auth/mobile/login',
      () =>
        request(app)
          .post('/api/v1/auth/mobile/login')
          .send({ email: 'outage@example.test', password: 'correct-horse-battery-staple' }),
    ],
    // A valid access token: requireAuth then has to look the session up in the database.
    [
      'GET /users/me',
      async () => {
        const { token } = await tokens.sign({ userId: UUID, sessionId: UUID });
        return request(app).get('/api/v1/users/me').set('Authorization', `Bearer ${token}`);
      },
    ],
  ];

  it.each(cases)('%s answers a neutral 503 within 7 s', async (_name, send) => {
    const started = Date.now();
    const res = await send();
    expect(Date.now() - started).toBeLessThan(DEADLINE_MS);
    expectNeutral503(res);
  });

  it('logs dependency.unavailable with only a code, never the URL or the driver message', () => {
    const lines = logs()
      .split('\n')
      .filter((line) => line.includes('dependency.unavailable'))
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    // GET /products maps its own failures to 503 (search deadline), the others go through the error handler.
    expect(lines.length).toBeGreaterThanOrEqual(cases.length - 1);
    for (const line of lines) {
      expect(line).toMatchObject({ dependency: 'database', msg: 'dependency.unavailable' });
      expect(['P1001', 'ECONNREFUSED']).toContain(line.code);
      expect(line).not.toHaveProperty('err');
    }
    const all = logs();
    expect(all).not.toContain(':1/');
    expect(all).not.toContain('Invalid `prisma');
    if (URL_PASSWORD.length > 0) expect(all).not.toContain(URL_PASSWORD);
    expect(all).not.toContain('unhandled error');
  });
});
