// Cookie checks not already covered elsewhere. Covered and not repeated here:
// exact mp_refresh/mp_csrf attributes on login, refresh and logout clearing, and
// no Set-Cookie on the mobile routes (tests/security/csrf-origin.test.ts,
// tests/integration/auth-login.test.ts, auth-refresh-logout.test.ts), no cookie
// on a login 429 (tests/security/auth-abuse.test.ts).
import { randomBytes } from 'node:crypto';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { registerUser, setCookies, webCookieRequest, webLogin, webLoginRequest } from '../helpers/auth.js';
import { signIn } from '../helpers/products.js';
import { ALLOWED_ORIGIN, buildTestApp } from '../helpers/testApp.js';
import { createTestPrisma, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
let app: Express;

/** Attributes of one Set-Cookie line, without the date-dependent ones. */
function stableAttributes(line: string): string[] {
  return line
    .split('; ')
    .slice(1)
    .filter((attribute) => !attribute.startsWith('Expires='))
    .sort();
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  ({ app } = buildTestApp({ prisma }));
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('cookies are only set by the web session routes', () => {
  it('register, failed web login and the other API routes set no cookie', async () => {
    const register = await request(app)
      .post('/api/v1/auth/register')
      .set('Origin', ALLOWED_ORIGIN)
      .send({ email: 'cookie@example.test', displayName: 'Cookie', password: 'correct-horse-battery-staple' });
    expect(register.status).toBe(201);
    const failedLogin = await webLoginRequest(app, 'cookie@example.test', 'not-the-password');
    expect(failedLogin.status).toBe(401);
    const member = await signIn(app);
    const others = [
      await request(app).get('/api/v1/health').set('Origin', ALLOWED_ORIGIN),
      await request(app).get('/api/v1/categories').set('Origin', ALLOWED_ORIGIN),
      await request(app).get('/api/v1/products').set('Origin', ALLOWED_ORIGIN),
      await request(app).get('/api/v1/users/me').set(member.auth).set('Origin', ALLOWED_ORIGIN),
      await request(app).get('/api/v1/conversations').set(member.auth).set('Origin', ALLOWED_ORIGIN),
    ];
    for (const res of [register, failedLogin, ...others]) expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('a refused web refresh (no CSRF header) sets no cookie', async () => {
    const user = await registerUser(app);
    const { cookies } = await webLogin(app, user.email);
    const refresh = cookies.find((cookie) => cookie.startsWith('mp_refresh='))?.split(';')[0] ?? '';
    const res = await request(app).post('/api/v1/auth/refresh').set('Origin', ALLOWED_ORIGIN).set('Cookie', refresh);
    expect(res.status).toBe(403);
    expect(res.headers['set-cookie']).toBeUndefined();
  });
});

describe('cookie attributes do not depend on NODE_ENV', () => {
  it('production sets, re-sets and clears the cookies with the same Secure/SameSite/Path/HttpOnly flags as test', async () => {
    const production = buildTestApp({
      prisma,
      env: { NODE_ENV: 'production', JWT_ACCESS_SECRET: randomBytes(36).toString('base64url') },
    }).app;
    const results: Record<string, string[][]> = {};
    for (const [name, target] of [
      ['test', app],
      ['production', production],
    ] as const) {
      const user = await registerUser(target);
      const login = await webLogin(target, user.email);
      const refreshed = setCookies(await webCookieRequest(target, '/auth/refresh', login.cookies));
      const cleared = setCookies(await webCookieRequest(target, '/auth/logout', refreshed));
      results[name] = [...login.cookies, ...cleared].map((line) => [
        line.slice(0, line.indexOf('=')),
        ...stableAttributes(line).filter((attribute) => !attribute.startsWith('Max-Age=')),
      ]);
    }
    expect(results.production).toEqual(results.test);
    expect(results.production).toEqual(
      expect.arrayContaining([
        ['mp_refresh', 'HttpOnly', 'Path=/api/v1/auth', 'SameSite=Strict', 'Secure'],
        ['mp_csrf', 'Path=/', 'SameSite=Strict', 'Secure'],
      ]),
    );
  });
});
