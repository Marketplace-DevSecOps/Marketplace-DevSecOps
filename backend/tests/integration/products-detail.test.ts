import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Category, Product, User } from '../../src/generated/prisma/client.js';
import { neutralError, signIn, UNKNOWN_ID } from '../helpers/products.js';
import { buildTestApp } from '../helpers/testApp.js';
import { createCategory, createProduct, createTestPrisma, createUser, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
const { app } = buildTestApp({ prisma });

let seller: User;
let category: Category;
let product: Product;

function getProduct(id: string) {
  return request(app).get(`/api/v1/products/${id}`);
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  seller = await createUser(prisma, { displayName: 'Vendeuse' });
  category = await createCategory(prisma);
  product = await createProduct(
    prisma,
    { sellerId: seller.id, categoryId: category.id },
    { title: 'Table basse', description: 'Chêne massif\nTrès bon état', price: '320.50' },
  );
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('GET /api/v1/products/:id (API-06)', () => {
  it('returns the public DTO of an active listing with a minimal seller', async () => {
    const res = await getProduct(product.id);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.body).toEqual({
      id: product.id,
      title: 'Table basse',
      description: 'Chêne massif\nTrès bon état',
      price: '320.50',
      currency: 'MAD',
      categoryId: category.id,
      seller: { id: seller.id, displayName: 'Vendeuse' },
      images: [],
      createdAt: product.createdAt.toISOString(),
      updatedAt: product.updatedAt.toISOString(),
    });
  });

  it('accepts an uppercase id and echoes it in lowercase', async () => {
    const res = await getProduct(product.id.toUpperCase());
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(product.id);
  });

  it('needs no session and ignores an invalid Authorization header', async () => {
    const res = await getProduct(product.id).set('Authorization', 'Bearer not.a.token');
    expect(res.status).toBe(200);
  });

  it('answers the same 404 for unknown, removed and inactive-category listings', async () => {
    const removed = await createProduct(prisma, { sellerId: seller.id, categoryId: category.id }, { status: 'REMOVED' });
    const inactive = await createCategory(prisma, { isActive: false });
    const hidden = await createProduct(prisma, { sellerId: seller.id, categoryId: inactive.id });
    const responses = await Promise.all([UNKNOWN_ID, removed.id, hidden.id].map(getProduct));
    for (const res of responses) {
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
    const [unknown, ...others] = responses.map(neutralError);
    for (const error of others) expect(error).toEqual(unknown);
  });

  it('hides a listing from the detail as soon as its seller removes it, even for the seller', async () => {
    const owner = await signIn(app);
    const created = await request(app)
      .post('/api/v1/products')
      .set(owner.auth)
      .send({ title: 'Lampe', description: 'Laiton', price: '15.00', currency: 'MAD', categoryId: category.id });
    expect(created.status).toBe(201);
    const id = created.body.id as string;
    expect((await getProduct(id)).status).toBe(200);
    expect((await request(app).delete(`/api/v1/products/${id}`).set(owner.auth)).status).toBe(204);
    expect((await getProduct(id)).status).toBe(404);
    expect((await getProduct(id).set(owner.auth)).status).toBe(404);
    const list = await request(app).get('/api/v1/products').query({ limit: 100 });
    expect((list.body.items as { id: string }[]).map((item) => item.id)).not.toContain(id);
  });

  it('hides a listing whose category is deactivated', async () => {
    await prisma.category.update({ where: { id: category.id }, data: { isActive: false } });
    expect((await getProduct(product.id)).status).toBe(404);
  });

  it.each([
    ['not-a-uuid'],
    ['123'],
    [`${UNKNOWN_ID}0`],
    [UNKNOWN_ID.slice(0, -1)],
    ['00000000-0000-0000-0000-00000000000g'],
    [encodeURIComponent("1' OR '1'='1")],
    ['x'.repeat(300)],
  ])('rejects the malformed id %s with 400 on params.id', async (id) => {
    const res = await getProduct(id);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([expect.objectContaining({ location: 'params', path: 'id' })]);
  });
});
