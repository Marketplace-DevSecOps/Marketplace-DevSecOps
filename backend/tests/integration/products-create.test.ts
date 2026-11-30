import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Category } from '../../src/generated/prisma/client.js';
import { collectPages, OWN_PRODUCT_DTO_KEYS, productBody, signIn, UNKNOWN_ID, type Member } from '../helpers/products.js';
import { buildTestApp } from '../helpers/testApp.js';
import { createCategory, createProduct, createTestPrisma, createUser, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
const { app } = buildTestApp({ prisma });

let category: Category;
let inactive: Category;
let member: Member;

function create(body: unknown, auth: Record<string, string> = member.auth) {
  return request(app)
    .post('/api/v1/products')
    .set(auth)
    .send(body as object);
}

/** POST must fail with 400 VALIDATION_ERROR and insert nothing. */
async function expectRejected(body: unknown, path?: string) {
  const res = await create(body);
  expect(res.status, JSON.stringify(body)).toBe(400);
  expect(res.body.error.code).toBe('VALIDATION_ERROR');
  if (path !== undefined) {
    expect(res.body.error.details).toEqual(expect.arrayContaining([expect.objectContaining({ location: 'body', path })]));
  }
  expect(await prisma.product.count()).toBe(0);
  return res;
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  category = await createCategory(prisma);
  inactive = await createCategory(prisma, { isActive: false });
  member = await signIn(app, 'Seller A');
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('POST /api/v1/products (API-07)', () => {
  it('creates an active listing for the session user and returns the owner DTO', async () => {
    const res = await create(productBody(category.id, { title: '  Vélo de ville  ', description: ' Révisé \n ' }));
    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers.location).toBe(`/api/v1/products/${res.body.id as string}`);
    expect(Object.keys(res.body).sort()).toEqual(OWN_PRODUCT_DTO_KEYS);
    expect(res.body).toMatchObject({
      title: 'Vélo de ville',
      description: 'Révisé',
      price: '1250.00',
      currency: 'MAD',
      categoryId: category.id,
      seller: { id: member.user.id, displayName: 'Seller A' },
      status: 'ACTIVE',
      version: 1,
    });
    const row = await prisma.product.findUniqueOrThrow({ where: { id: res.body.id as string } });
    expect(row).toMatchObject({ sellerId: member.user.id, status: 'ACTIVE', version: 1, title: 'Vélo de ville' });
    expect(row.price.toFixed(2)).toBe('1250.00');
  });

  it('requires a session before looking at the body', async () => {
    const attempts: Record<string, string>[] = [{}, { Authorization: 'Bearer not.a.token' }, { Authorization: member.accessToken }];
    for (const auth of attempts) {
      const res = await create(productBody(category.id, { sellerId: UNKNOWN_ID }), auth);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    }
    expect(await prisma.product.count()).toBe(0);
  });

  it('refuses a session whose user has been disabled', async () => {
    await prisma.user.update({ where: { id: member.user.id }, data: { status: 'DISABLED' } });
    expect((await create(productBody(category.id))).status).toBe(401);
    expect(await prisma.product.count()).toBe(0);
  });

  it.each([
    ['sellerId of another user', 'sellerId', async () => (await createUser(prisma)).id],
    ['sellerId of the caller', 'sellerId', () => Promise.resolve(member.user.id)],
    ['status REMOVED', 'status', () => Promise.resolve('REMOVED')],
    ['status ACTIVE', 'status', () => Promise.resolve('ACTIVE')],
    ['version', 'version', () => Promise.resolve(7)],
    ['id', 'id', () => Promise.resolve(UNKNOWN_ID)],
    ['createdAt', 'createdAt', () => Promise.resolve('2020-01-01T00:00:00.000Z')],
    ['seller object', 'seller', () => Promise.resolve({ id: UNKNOWN_ID })],
  ])('rejects a forged %s with 400 and inserts nothing', async (_label, field, value) => {
    const res = await expectRejected(productBody(category.id, { [field]: await value() }));
    expect(res.body.error.details).toEqual([expect.objectContaining({ location: 'body', code: 'unrecognized_keys' })]);
  });

  it('rejects an inactive or unknown category with the same neutral detail', async () => {
    const detail = [{ location: 'body', path: 'categoryId', code: 'invalid_value', message: 'Invalid value.' }];
    for (const categoryId of [inactive.id, UNKNOWN_ID]) {
      const res = await expectRejected(productBody(categoryId));
      expect(res.body.error.details).toEqual(detail);
    }
    await expectRejected(productBody('not-a-uuid'), 'categoryId');
  });

  it.each([['0.01'], ['1.00'], ['999999.99'], ['1000000.00']])('accepts the price %s', async (price) => {
    const res = await create(productBody(category.id, { price }));
    expect(res.status).toBe(201);
    expect(res.body.price).toBe(price);
  });

  it.each([
    ['0', '0'],
    ['0.00', '0.00'],
    ['0.001', '0.001'],
    ['1000000.01', '1000000.01'],
    ['10000000.00', '10000000.00'],
    ['negative', '-1.00'],
    ['exponent', '1e3'],
    ['three decimals', '10.123'],
    ['one decimal', '10.5'],
    ['no decimals', '10'],
    ['leading zero', '01.00'],
    ['comma', '10,00'],
    ['spaces', ' 10.00 '],
    ['JSON number', 10],
    ['JSON decimal number', 10.5],
    ['null', null],
    ['Infinity', 'Infinity'],
    ['NaN', 'NaN'],
  ])('rejects the price %s', async (_label, price) => {
    await expectRejected(productBody(category.id, { price }), 'price');
  });

  it.each([['EUR'], ['USD'], ['mad'], [''], [null]])('rejects the currency %s', async (currency) => {
    await expectRejected(productBody(category.id, { currency }), 'currency');
  });

  it.each(['title', 'description', 'price', 'currency', 'categoryId'])('rejects a body without %s', async (field) => {
    const body = Object.fromEntries(Object.entries(productBody(category.id)).filter(([key]) => key !== field));
    await expectRejected(body, field);
  });

  it('bounds the title and description in code points', async () => {
    expect((await create(productBody(category.id, { title: '🚲'.repeat(120) }))).status).toBe(201);
    expect((await create(productBody(category.id, { description: 'é'.repeat(5000) }))).status).toBe(201);
    await prisma.product.deleteMany();
    await expectRejected(productBody(category.id, { title: 'x'.repeat(121) }), 'title');
    await expectRejected(productBody(category.id, { title: '🚲'.repeat(121) }), 'title');
    await expectRejected(productBody(category.id, { description: 'x'.repeat(5001) }), 'description');
  });

  it('rejects blank text and forbidden control characters', async () => {
    await expectRejected(productBody(category.id, { title: '   ' }), 'title');
    await expectRejected(productBody(category.id, { description: '\n\t ' }), 'description');
    await expectRejected(productBody(category.id, { title: 'Vélo\nde ville' }), 'title');
    await expectRejected(productBody(category.id, { title: 'Vélo\u0000' }), 'title');
    await expectRejected(productBody(category.id, { description: 'ok\u0000' }), 'description');
    await expectRejected(productBody(category.id, { description: 'ok\u001b[31m' }), 'description');
    expect((await create(productBody(category.id, { description: 'ligne 1\r\n\tligne 2' }))).status).toBe(201);
  });

  it('rejects a non-object body', async () => {
    for (const body of [[], 'title', 42]) {
      const res = await request(app).post('/api/v1/products').set(member.auth).set('Content-Type', 'application/json').send(JSON.stringify(body));
      expect(res.status).toBe(400);
    }
    expect(await prisma.product.count()).toBe(0);
  });
});

describe('GET /api/v1/users/me/products (API-07)', () => {
  it('lists only the caller’s listings, every status, newest first, as owner DTOs', async () => {
    const other = await signIn(app, 'Seller B');
    const base = Date.parse('2026-02-01T00:00:00.000Z');
    const mine = [
      await createProduct(prisma, { sellerId: member.user.id, categoryId: category.id }, { createdAt: new Date(base) }),
      await createProduct(prisma, { sellerId: member.user.id, categoryId: inactive.id }, { createdAt: new Date(base + 1000) }),
      await createProduct(prisma, { sellerId: member.user.id, categoryId: category.id }, { status: 'REMOVED', createdAt: new Date(base + 2000) }),
    ];
    await createProduct(prisma, { sellerId: other.user.id, categoryId: category.id }, { createdAt: new Date(base + 500) });

    const res = await request(app).get('/api/v1/users/me/products').set(member.auth);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect((res.body.items as { id: string }[]).map((item) => item.id)).toEqual(mine.map((p) => p.id).reverse());
    for (const item of res.body.items as Record<string, unknown>[]) {
      expect(Object.keys(item).sort()).toEqual(OWN_PRODUCT_DTO_KEYS);
      expect(item.seller).toEqual({ id: member.user.id, displayName: 'Seller A' });
    }
    expect(res.body.nextCursor).toBeNull();
  });

  it('filters by status', async () => {
    const active = await createProduct(prisma, { sellerId: member.user.id, categoryId: category.id });
    const removed = await createProduct(prisma, { sellerId: member.user.id, categoryId: category.id }, { status: 'REMOVED' });
    const list = async (status: string) =>
      ((await request(app).get('/api/v1/users/me/products').set(member.auth).query({ status })).body.items as { id: string }[]).map((item) => item.id);
    expect(await list('ACTIVE')).toEqual([active.id]);
    expect(await list('REMOVED')).toEqual([removed.id]);
    expect((await request(app).get('/api/v1/users/me/products').set(member.auth).query({ status: 'DELETED' })).status).toBe(400);
  });

  it('paginates without duplicates or gaps and binds the cursor to the status filter', async () => {
    const base = Date.parse('2026-03-01T00:00:00.000Z');
    const created = [];
    for (let i = 0; i < 7; i += 1) {
      created.push(
        await createProduct(
          prisma,
          { sellerId: member.user.id, categoryId: category.id },
          // Ties on createdAt, broken by id.
          { createdAt: new Date(base + Math.floor(i / 2) * 1000) },
        ),
      );
    }
    const expected = [...created]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1))
      .map((p) => p.id);
    for (const limit of [1, 2, 3, 7, 8]) {
      const { ids } = await collectPages(app, '/api/v1/users/me/products', { limit }, member.auth);
      expect(ids, `limit ${String(limit)}`).toEqual(expected);
    }
    const first = await request(app).get('/api/v1/users/me/products').set(member.auth).query({ limit: 2 });
    const replay = await request(app)
      .get('/api/v1/users/me/products')
      .set(member.auth)
      .query({ limit: 2, status: 'ACTIVE', cursor: first.body.nextCursor as string });
    expect(replay.status).toBe(400);
    expect(replay.body.error.details).toEqual([expect.objectContaining({ location: 'query', path: 'cursor' })]);
    expect((await request(app).get('/api/v1/users/me/products').set(member.auth).query({ limit: 101 })).status).toBe(400);
  });

  it('requires a session', async () => {
    expect((await request(app).get('/api/v1/users/me/products')).status).toBe(401);
  });
});
