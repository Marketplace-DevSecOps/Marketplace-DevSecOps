// Realistic mobile and web sessions under the production quota limits
// (`quotas: {}`): normal use must never meet a 429.
import { randomUUID } from 'node:crypto';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mobileLogin, registerUser, setCookies, webCookieRequest, webLogin } from '../helpers/auth.js';
import { openConversation, sendMessage } from '../helpers/messaging.js';
import { productBody, type Member } from '../helpers/products.js';
import { ALLOWED_ORIGIN, buildTestApp } from '../helpers/testApp.js';
import { createCategory, createTestPrisma, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
let app: Express;
let statuses: { step: string; status: number }[];

function record(step: string, res: request.Response): request.Response {
  statuses.push({ step, status: res.status });
  return res;
}

async function mobileMember(displayName: string): Promise<Member & { refreshToken: string }> {
  const user = await registerUser(app, { displayName });
  const { accessToken, refreshToken } = await mobileLogin(app, user.email);
  return { user, accessToken, refreshToken, auth: { Authorization: `Bearer ${accessToken}` } };
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  ({ app } = buildTestApp({ prisma, quotas: {} }));
  statuses = [];
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('client flows under the production quotas', () => {
  it('mobile: register, login, refreshes, listings, searches, conversations and messages never get 429', async () => {
    const category = await createCategory(prisma);
    const seller = await mobileMember('Vendeur A');
    const buyer = await mobileMember('Acheteur B');

    for (let i = 0; i < 10; i += 1) {
      const res = record('mobile refresh', await request(app).post('/api/v1/auth/mobile/refresh').send({ refreshToken: seller.refreshToken }));
      seller.refreshToken = res.body.refreshToken as string;
      seller.accessToken = res.body.accessToken as string;
      seller.auth = { Authorization: `Bearer ${seller.accessToken}` };
    }

    const productIds: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const res = record(
        'product create',
        await request(app)
          .post('/api/v1/products')
          .set(seller.auth)
          .send(productBody(category.id, { title: `Vélo ${String(i)}` })),
      );
      productIds.push(res.body.id as string);
    }
    const [firstId] = productIds;
    for (let version = 1; version <= 5; version += 1) {
      record(
        'product patch',
        await request(app)
          .patch(`/api/v1/products/${String(firstId)}`)
          .set(seller.auth)
          .send({ version, price: `${String(1000 + version)}.00` }),
      );
    }

    for (let i = 0; i < 30; i += 1) {
      record('search', await request(app).get('/api/v1/products').query(i % 2 === 0 ? { q: 'vélo' } : { sort: 'price_asc' }));
    }

    const conversationIds: string[] = [];
    for (const productId of productIds) {
      conversationIds.push(record('conversation open', await openConversation(app, buyer, productId)).body.id as string);
    }
    for (const productId of productIds) record('conversation re-open', await openConversation(app, buyer, productId));

    const [conversationId] = conversationIds;
    for (let i = 0; i < 20; i += 1) {
      const sender = i % 2 === 0 ? buyer : seller;
      record(
        'message',
        await sendMessage(app, sender, String(conversationId), { clientMessageId: randomUUID(), body: `Message ${String(i)}` }),
      );
    }

    expect(statuses).toHaveLength(10 + 5 + 5 + 30 + 10 + 20);
    expect(statuses.filter(({ status }) => status === 429)).toEqual([]);
    expect(statuses.filter(({ status }) => status >= 400)).toEqual([]);
  });

  it('web: login, refreshes with CSRF and logout never get 429', async () => {
    const user = await registerUser(app);
    const login = await webLogin(app, user.email);
    let cookies = login.cookies;
    for (let i = 0; i < 5; i += 1) {
      const res = record('web refresh', await webCookieRequest(app, '/auth/refresh', cookies));
      cookies = setCookies(res);
    }
    record('web logout', await webCookieRequest(app, '/auth/logout', cookies));
    record('search', await request(app).get('/api/v1/products').set('Origin', ALLOWED_ORIGIN));

    expect(statuses).toHaveLength(7);
    expect(statuses.filter(({ status }) => status >= 400)).toEqual([]);
  });
});
