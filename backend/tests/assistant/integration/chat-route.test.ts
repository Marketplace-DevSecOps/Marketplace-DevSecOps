// Smoke tests of POST /api/v1/assistant/chat (API-12) on the real test
// database. The full matrix lives in chat-contract, chat-security and chat-resilience.
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ConfigError } from '../../../src/infrastructure/config.js';
import { signIn } from '../../helpers/products.js';
import { buildTestApp } from '../../helpers/testApp.js';
import { createCategory, createProduct, createTestPrisma, createUser, truncateAll } from '../../helpers/testDb.js';

const PATH = '/api/v1/assistant/chat';
const prisma = createTestPrisma();
const { app } = buildTestApp({ prisma });

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('POST /assistant/chat', () => {
  it('answers 401 without a session', async () => {
    const res = await request(app).post(PATH).send({ message: 'lampe' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('answers with the mock and a seeded public product', async () => {
    const seller = await createUser(prisma);
    const category = await createCategory(prisma);
    const product = await createProduct(prisma, { sellerId: seller.id, categoryId: category.id }, { title: 'Lampe de bureau', price: '250.00' });
    const member = await signIn(app);

    const res = await request(app).post(PATH).set(member.auth).send({ message: 'Je cherche une lampe à moins de 500' });

    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['mode', 'products', 'reply', 'requestId']);
    expect(res.body.mode).toBe('mock');
    expect(res.body.products.map((p: { id: string }) => p.id)).toEqual([product.id]);
    expect(res.body.reply).toContain('Lampe de bureau');
    expect(res.body.requestId).toBe(res.headers['x-request-id']);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('refuses ASSISTANT_MODE=provider at startup while no adapter is registered', () => {
    expect(() => buildTestApp({ prisma, env: { ASSISTANT_MODE: 'provider' } })).toThrow(ConfigError);
  });
});
