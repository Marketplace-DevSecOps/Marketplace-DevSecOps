// Malformed and wrong-type bodies on every write route (POST/PATCH/DELETE from
// the mounted router): broken JSON is 400 MALFORMED_JSON, a text/plain or form
// body is 415 UNSUPPORTED_MEDIA_TYPE (requireJsonBody, before the body is read),
// with a neutral body that never echoes the payload. Bodyless Web refresh/logout
// are not affected.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listApiRoutes } from '../helpers/routes.js';
import { ALLOWED_ORIGIN, buildTestApp } from '../helpers/testApp.js';
import { createTestPrisma } from '../helpers/testDb.js';

const SENTINEL = 'payload-sentinel-7f3a';
const UUID = '7d0f2b4e-0c5a-4f7e-9b1d-2a3c4d5e6f70';

const prisma = createTestPrisma();
const { app } = buildTestApp({ prisma });

beforeAll(async () => {
  await prisma.$connect();
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** `[METHOD, concrete path]` of every write route, path parameters filled with a UUID. */
const WRITE_ROUTES: [string, string][] = listApiRoutes(app.router)
  .map((route) => route.split(' ') as [string, string])
  .filter(([method]) => ['POST', 'PATCH', 'DELETE'].includes(method))
  .map(([method, path]) => [method, path.replace(/\{[A-Za-z0-9_]+\}/g, UUID)]);

function send(method: string, path: string) {
  const lower = method.toLowerCase() as 'post' | 'patch' | 'delete';
  return request(app)[lower](path);
}

function expectNeutral(res: request.Response, status: number, code: string): void {
  expect(res.status).toBe(status);
  expect(Object.keys(res.body as object)).toEqual(['error']);
  expect(Object.keys(res.body.error as object).sort()).toEqual(['code', 'correlationId', 'message']);
  expect(res.body.error.code).toBe(code);
  expect(res.text).not.toContain(SENTINEL);
}

describe('write routes refuse malformed and non-JSON bodies', () => {
  it('finds the write routes of the API', () => {
    const routes = WRITE_ROUTES.map(([method, path]) => `${method} ${path}`);
    expect(routes).toEqual(
      expect.arrayContaining([
        'POST /api/v1/auth/register',
        'POST /api/v1/auth/logout',
        `PATCH /api/v1/products/${UUID}`,
        `DELETE /api/v1/products/${UUID}`,
        `POST /api/v1/conversations/${UUID}/messages`,
        'POST /api/v1/assistant/chat',
      ]),
    );
  });

  it.each(WRITE_ROUTES)('%s %s: broken JSON is 400 MALFORMED_JSON', async (method, path) => {
    const res = await send(method, path).set('Content-Type', 'application/json').send(`{"${SENTINEL}":`);
    expectNeutral(res, 400, 'MALFORMED_JSON');
  });

  it.each(WRITE_ROUTES)('%s %s: a text/plain body is 415 UNSUPPORTED_MEDIA_TYPE', async (method, path) => {
    const res = await send(method, path).set('Content-Type', 'text/plain').send(`{"email":"${SENTINEL}"}`);
    expectNeutral(res, 415, 'UNSUPPORTED_MEDIA_TYPE');
  });

  it.each(WRITE_ROUTES)('%s %s: a form body is 415 UNSUPPORTED_MEDIA_TYPE', async (method, path) => {
    const res = await send(method, path).set('Content-Type', 'application/x-www-form-urlencoded').send(`email=${SENTINEL}`);
    expectNeutral(res, 415, 'UNSUPPORTED_MEDIA_TYPE');
  });

  it.each(WRITE_ROUTES)('%s %s: a body without Content-Type is 415 UNSUPPORTED_MEDIA_TYPE', async (method, path) => {
    const res = await send(method, path).set('Content-Length', String(SENTINEL.length)).send(Buffer.from(SENTINEL)).unset('Content-Type');
    expectNeutral(res, 415, 'UNSUPPORTED_MEDIA_TYPE');
  });
});

describe('bodyless write requests are not affected', () => {
  it('Web logout without a body (allowed Origin, no cookie) is 204', async () => {
    const res = await request(app).post('/api/v1/auth/logout').set('Origin', ALLOWED_ORIGIN);
    expect(res.status).toBe(204);
  });

  it('Web refresh without a body is judged on its cookie (401), not on its media type', async () => {
    const res = await request(app).post('/api/v1/auth/refresh').set('Origin', ALLOWED_ORIGIN);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('application/json with a charset parameter is accepted', async () => {
    const res = await request(app)
      .post('/api/v1/auth/mobile/logout')
      .set('Content-Type', 'application/json; charset=utf-8')
      .send(JSON.stringify({ refreshToken: 'x'.repeat(43) }));
    expect(res.status).not.toBe(415);
  });
});
