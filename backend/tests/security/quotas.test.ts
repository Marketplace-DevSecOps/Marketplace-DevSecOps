// Phase 7 abuse quotas (src/middlewares/quotas.ts): registration, public search,
// listing create/update and conversation open. Low limits keep the tests fast;
// the production values are checked through DEFAULT_QUOTA_LIMITS and the
// RateLimit-Policy header.
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Category } from '../../src/generated/prisma/client.js';
import { DEFAULT_QUOTA_LIMITS, type QuotaLimits } from '../../src/middlewares/quotas.js';
import { TEST_PASSWORD } from '../helpers/auth.js';
import { openConversation, publishProduct } from '../helpers/messaging.js';
import { productBody, signIn, UNKNOWN_ID, type Member } from '../helpers/products.js';
import { ALLOWED_ORIGIN, buildTestApp } from '../helpers/testApp.js';
import { createCategory, createTestPrisma, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
const LIMIT = 3;
let category: Category;
let counter = 0;

function appWith(quotas: Partial<QuotaLimits>, env: Record<string, string> = {}): Express {
  return buildTestApp({ prisma, quotas, env }).app;
}

function registerBody(overrides: Record<string, unknown> = {}) {
  counter += 1;
  return { email: `quota${String(counter)}@example.test`, displayName: `Quota ${String(counter)}`, password: TEST_PASSWORD, ...overrides };
}

function register(app: Express, body: Record<string, unknown> = registerBody()) {
  return request(app).post('/api/v1/auth/register').set('Origin', ALLOWED_ORIGIN).send(body);
}

/** The 429 of every quota: neutral body, Retry-After, exposed to the allowed browser origin. */
function expectLimited(res: request.Response) {
  expect(res.status).toBe(429);
  expect(res.body.error).toMatchObject({ code: 'RATE_LIMITED', message: 'Too many requests. Try again later.' });
  expect(Object.keys(res.body.error).sort()).toEqual(['code', 'correlationId', 'message']);
  expect(res.body.error.correlationId).toBe(res.headers['x-request-id']);
  expect(res.headers['retry-after']).toMatch(/^\d+$/);
  expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  expect(res.headers['access-control-allow-origin']).toBe(ALLOWED_ORIGIN);
  expect(String(res.headers['access-control-expose-headers'])).toMatch(/(^|,\s*)Retry-After(\s*,|$)/i);
  expect(res.headers['cache-control']).toBe('no-store');
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  category = await createCategory(prisma);
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('production limits', () => {
  it('DEFAULT_QUOTA_LIMITS holds the decided values', () => {
    expect(DEFAULT_QUOTA_LIMITS).toEqual({
      registerPerIp: 20,
      productCreatesPerUser: 20,
      productUpdatesPerUser: 60,
      productImagesPerUser: 60,
      conversationOpensPerUser: 60,
      productSearchesPerIp: 120,
    });
    expect(Object.isFrozen(DEFAULT_QUOTA_LIMITS)).toBe(true);
  });

  it('each flow announces its production limit and window in RateLimit-Policy', async () => {
    const app = appWith({});
    const seller = await signIn(app);
    const buyer = await signIn(app);
    const productId = await publishProduct(app, seller, category.id);
    const responses = {
      'register-ip"; q=20; w=3600': await register(app),
      'product-search-ip"; q=120; w=60': await request(app).get('/api/v1/products'),
      'product-create-user"; q=20; w=3600': await request(app).post('/api/v1/products').set(seller.auth).send(productBody(category.id)),
      'product-update-user"; q=60; w=3600': await request(app)
        .patch(`/api/v1/products/${productId}`)
        .set(seller.auth)
        .send({ version: 1, price: '1100.00' }),
      'conversation-open-user"; q=60; w=3600': await openConversation(app, buyer, productId),
    };
    for (const [policy, res] of Object.entries(responses)) {
      expect(res.status).toBeLessThan(300);
      // draft-8: "<identifier>"; q=<limit>; w=<window s>; pk=<hash of the key>
      const announced = String(res.headers['ratelimit-policy'])
        .split(';')
        .slice(0, 3)
        .map((part) => part.trim())
        .join('; ');
      expect(announced).toBe(`"${policy}`);
    }
  });
});

describe('POST /auth/register: per IP', () => {
  it(`allows ${String(LIMIT)} registrations, then 429 without creating the account`, async () => {
    const app = appWith({ registerPerIp: LIMIT });
    for (let i = 0; i < LIMIT; i += 1) expect((await register(app)).status).toBe(201);
    expectLimited(await register(app));
    expect(await prisma.user.count()).toBe(LIMIT);
  });

  it('counts invalid bodies (the limiter runs before validation)', async () => {
    const app = appWith({ registerPerIp: LIMIT });
    for (let i = 0; i < LIMIT; i += 1) {
      expect((await register(app, registerBody({ password: 'short', role: 'ADMIN' }))).status).toBe(400);
    }
    expectLimited(await register(app));
    expect(await prisma.user.count()).toBe(0);
  });

  it('a rotating X-Forwarded-For does not reset the quota (TRUST_PROXY=false)', async () => {
    const app = appWith({ registerPerIp: LIMIT }, { TRUST_PROXY: 'false' });
    for (let i = 0; i < LIMIT; i += 1) {
      expect((await register(app).set('X-Forwarded-For', `203.0.113.${String(i + 1)}`)).status).toBe(201);
    }
    expectLimited(await register(app).set('X-Forwarded-For', '198.51.100.7'));
  });
});

describe('GET /products: per IP', () => {
  it(`allows ${String(LIMIT)} searches, then 429; detail and categories stay open`, async () => {
    const app = appWith({ productSearchesPerIp: LIMIT });
    const seller = await signIn(app);
    const productId = await publishProduct(app, seller, category.id);
    for (let i = 0; i < LIMIT; i += 1) {
      expect((await request(app).get('/api/v1/products').query({ q: `vélo ${String(i)}` })).status).toBe(200);
    }
    expectLimited(await request(app).get('/api/v1/products').set('Origin', ALLOWED_ORIGIN));
    // Invalid queries count too.
    expect((await request(app).get('/api/v1/products').query({ limit: 0 })).status).toBe(429);
    for (let i = 0; i < LIMIT * 2; i += 1) {
      expect((await request(app).get(`/api/v1/products/${productId}`)).status).toBe(200);
      expect((await request(app).get(`/api/v1/products/${UNKNOWN_ID}`)).status).toBe(404);
      expect((await request(app).get('/api/v1/categories')).status).toBe(200);
    }
  });
});

describe('POST /products: per user', () => {
  it(`allows ${String(LIMIT)} creates, then 429; another user is not affected`, async () => {
    const app = appWith({ productCreatesPerUser: LIMIT });
    const [a, b] = [await signIn(app), await signIn(app)];
    for (let i = 0; i < LIMIT; i += 1) {
      expect((await request(app).post('/api/v1/products').set(a.auth).send(productBody(category.id))).status).toBe(201);
    }
    expectLimited(await request(app).post('/api/v1/products').set(a.auth).set('Origin', ALLOWED_ORIGIN).send(productBody(category.id)));
    expect(await prisma.product.count({ where: { sellerId: a.user.id } })).toBe(LIMIT);
    expect((await request(app).post('/api/v1/products').set(b.auth).send(productBody(category.id))).status).toBe(201);
  });

  it('counts invalid bodies; an anonymous request is 401 and does not count', async () => {
    const app = appWith({ productCreatesPerUser: LIMIT });
    const a = await signIn(app);
    for (let i = 0; i < LIMIT; i += 1) {
      expect((await request(app).post('/api/v1/products').send(productBody(category.id))).status).toBe(401);
    }
    for (let i = 0; i < LIMIT; i += 1) {
      const res = await request(app).post('/api/v1/products').set(a.auth).send(productBody(category.id, { sellerId: UNKNOWN_ID }));
      expect(res.status).toBe(400);
    }
    expectLimited(await request(app).post('/api/v1/products').set(a.auth).set('Origin', ALLOWED_ORIGIN).send(productBody(category.id)));
  });
});

describe('PATCH /products/:id: per user', () => {
  async function patch(app: Express, member: Member, productId: string, version: number) {
    return request(app).patch(`/api/v1/products/${productId}`).set(member.auth).set('Origin', ALLOWED_ORIGIN).send({ version, price: '1100.00' });
  }

  it(`allows ${String(LIMIT)} updates, then 429; another user is not affected`, async () => {
    const app = appWith({ productUpdatesPerUser: LIMIT });
    const [a, b] = [await signIn(app), await signIn(app)];
    const [own, other] = [await publishProduct(app, a, category.id), await publishProduct(app, b, category.id)];
    for (let version = 1; version <= LIMIT; version += 1) expect((await patch(app, a, own, version)).status).toBe(200);
    expectLimited(await patch(app, a, own, LIMIT + 1));
    expect((await prisma.product.findUniqueOrThrow({ where: { id: own } })).version).toBe(LIMIT + 1);
    expect((await patch(app, b, other, 1)).status).toBe(200);
  });

  it('every request counts, 404s and stale versions included', async () => {
    const app = appWith({ productUpdatesPerUser: LIMIT });
    const a = await signIn(app);
    const own = await publishProduct(app, a, category.id);
    expect((await patch(app, a, UNKNOWN_ID, 1)).status).toBe(404);
    expect((await patch(app, a, own, 7)).status).toBe(409);
    expect((await patch(app, a, own, 1)).status).toBe(200);
    expectLimited(await patch(app, a, own, 2));
  });
});

describe('POST /conversations: per user', () => {
  it(`allows ${String(LIMIT)} opens (re-opens included), then 429; another buyer is not affected`, async () => {
    const app = appWith({ conversationOpensPerUser: LIMIT });
    const [seller, buyer, other] = [await signIn(app), await signIn(app), await signIn(app)];
    const productId = await publishProduct(app, seller, category.id);
    const statuses: number[] = [];
    for (let i = 0; i < LIMIT; i += 1) statuses.push((await openConversation(app, buyer, productId)).status);
    expect(statuses).toEqual([201, 200, 200]);
    expectLimited(await openConversation(app, buyer, productId).set('Origin', ALLOWED_ORIGIN));
    expect((await openConversation(app, other, productId)).status).toBe(201);
    expect(await prisma.conversation.count()).toBe(2);
  });

  it('counts refused opens (unknown listing, own listing)', async () => {
    const app = appWith({ conversationOpensPerUser: LIMIT });
    const seller = await signIn(app);
    const productId = await publishProduct(app, seller, category.id);
    expect((await openConversation(app, seller, UNKNOWN_ID)).status).toBe(404);
    expect((await openConversation(app, seller, productId)).status).toBe(403);
    expect((await openConversation(app, seller, productId)).status).toBe(403);
    expectLimited(await openConversation(app, seller, productId).set('Origin', ALLOWED_ORIGIN));
  });
});
