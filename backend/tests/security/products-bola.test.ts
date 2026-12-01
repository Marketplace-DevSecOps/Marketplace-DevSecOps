import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Category, Product } from '../../src/generated/prisma/client.js';
import { neutralError, signIn, UNKNOWN_ID, type Member } from '../helpers/products.js';
import { buildTestApp } from '../helpers/testApp.js';
import { createCategory, createConversation, createProduct, createTestPrisma, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
const { app } = buildTestApp({ prisma });

let a: Member;
let b: Member;
let c: Member;
let admin: Member;
let category: Category;
/** A's active listing. */
let product: Product;

function patch(id: string, member: Member, body: unknown) {
  return request(app)
    .patch(`/api/v1/products/${id}`)
    .set(member.auth)
    .send(body as object);
}

function remove(id: string, member: Member) {
  return request(app).delete(`/api/v1/products/${id}`).set(member.auth);
}

function ownIds(member: Member, query: Record<string, string> = {}) {
  return request(app)
    .get('/api/v1/users/me/products')
    .set(member.auth)
    .query({ limit: 100, ...query })
    .then((res) => (res.body.items as { id: string }[]).map((item) => item.id));
}

function row(id: string = product.id) {
  return prisma.product.findUniqueOrThrow({ where: { id } });
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  [a, b, c, admin] = [await signIn(app, 'A'), await signIn(app, 'B'), await signIn(app, 'C'), await signIn(app, 'Admin')];
  await prisma.user.update({ where: { id: admin.user.id }, data: { role: 'ADMIN' } });
  category = await createCategory(prisma);
  product = await createProduct(prisma, { sellerId: a.user.id, categoryId: category.id }, { title: 'Annonce de A', price: '99.00' });
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('BOLA on PATCH/DELETE /api/v1/products/:id (API-08)', () => {
  it.each([
    ['B', () => b],
    ['admin', () => admin],
  ])('%s cannot edit A’s listing: same 404 as an unknown id, row unchanged', async (_label, who) => {
    const before = await row();
    const forged = await patch(product.id, who(), { version: before.version, title: 'pris', price: '1.00' });
    const unknown = await patch(UNKNOWN_ID, who(), { version: before.version, title: 'pris' });
    expect(forged.status).toBe(404);
    expect(neutralError(forged)).toEqual(neutralError(unknown));
    expect(await row()).toEqual(before);
  });

  it.each([
    ['B', () => b],
    ['admin', () => admin],
  ])('%s cannot remove A’s listing: same 404 as an unknown id, row unchanged', async (_label, who) => {
    const before = await row();
    const forged = await remove(product.id, who());
    const unknown = await remove(UNKNOWN_ID, who());
    expect(forged.status).toBe(404);
    expect(neutralError(forged)).toEqual(neutralError(unknown));
    expect(await row()).toEqual(before);
    expect((await request(app).get(`/api/v1/products/${product.id}`)).status).toBe(200);
  });

  it('B gets 404, not 409, with a stale version: no hint that the listing exists', async () => {
    await patch(product.id, a, { version: 1, title: 'v2' });
    const res = await patch(product.id, b, { version: 1, title: 'pris' });
    expect(res.status).toBe(404);
  });

  it('cannot transfer a listing by forging sellerId, status or currency in PATCH', async () => {
    const before = await row();
    for (const extra of [{ sellerId: b.user.id }, { status: 'REMOVED' }, { currency: 'EUR' }, { id: UNKNOWN_ID }, { seller: { id: b.user.id } }]) {
      const res = await patch(product.id, a, { version: 1, title: 'ok', ...extra });
      expect(res.status, JSON.stringify(extra)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect(await row()).toEqual(before);
  });

  it('requires a session before anything else', async () => {
    const before = await row();
    expect((await request(app).patch(`/api/v1/products/${product.id}`).send({ version: 1, title: 'x' })).status).toBe(401);
    expect((await request(app).delete(`/api/v1/products/${product.id}`)).status).toBe(401);
    expect((await request(app).patch('/api/v1/products/not-a-uuid').send({})).status).toBe(401);
    expect(await row()).toEqual(before);
  });
});

describe('owner view GET /api/v1/users/me/products', () => {
  it('never shows another user’s listings, for B, C or admin', async () => {
    const removedA = await createProduct(prisma, { sellerId: a.user.id, categoryId: category.id }, { status: 'REMOVED' });
    const ofB = await createProduct(prisma, { sellerId: b.user.id, categoryId: category.id });
    expect((await ownIds(a)).sort()).toEqual([product.id, removedA.id].sort());
    expect(await ownIds(b)).toEqual([ofB.id]);
    expect(await ownIds(c)).toEqual([]);
    expect(await ownIds(admin)).toEqual([]);
    for (const status of ['ACTIVE', 'REMOVED']) {
      expect(await ownIds(b, { status })).not.toContain(product.id);
      expect(await ownIds(admin, { status })).not.toContain(removedA.id);
    }
  });

  it('refuses a seller filter in the query', async () => {
    const res = await request(app).get('/api/v1/users/me/products').set(b.auth).query({ sellerId: a.user.id });
    expect(res.status).toBe(400);
  });

  it('refuses A’s cursor when B replays it', async () => {
    await createProduct(prisma, { sellerId: a.user.id, categoryId: category.id });
    const first = await request(app).get('/api/v1/users/me/products').set(a.auth).query({ limit: 1 });
    expect(first.body.nextCursor).toEqual(expect.any(String));
    const replay = await request(app).get('/api/v1/users/me/products').set(b.auth).query({ limit: 1, cursor: first.body.nextCursor as string });
    expect(replay.status).toBe(400);
    expect(replay.body.error.details).toEqual([expect.objectContaining({ location: 'query', path: 'cursor' })]);
  });
});

describe('versioned PATCH /api/v1/products/:id', () => {
  it('updates the allowed fields, increments the version and keeps the seller', async () => {
    const other = await createCategory(prisma);
    const res = await patch(product.id, a, { version: 1, title: ' Nouveau titre ', price: '120.00', categoryId: other.id, description: 'Neuf' });
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toMatchObject({
      id: product.id,
      title: 'Nouveau titre',
      description: 'Neuf',
      price: '120.00',
      categoryId: other.id,
      status: 'ACTIVE',
      version: 2,
      seller: { id: a.user.id },
    });
    expect(new Date(res.body.updatedAt as string).getTime()).toBeGreaterThanOrEqual(product.updatedAt.getTime());
    expect(await row()).toMatchObject({ sellerId: a.user.id, version: 2, title: 'Nouveau titre' });
  });

  it('answers 409 CONFLICT to a stale or future version and changes nothing', async () => {
    expect((await patch(product.id, a, { version: 1, title: 'v2' })).status).toBe(200);
    const before = await row();
    for (const version of [1, 3, 99]) {
      const res = await patch(product.id, a, { version, title: 'perdu' });
      expect(res.status, String(version)).toBe(409);
      expect(res.body.error.code).toBe('CONFLICT');
    }
    expect(await row()).toEqual(before);
  });

  it('lets exactly one of several concurrent PATCHes at the same version succeed', async () => {
    const titles = ['un', 'deux', 'trois', 'quatre', 'cinq'];
    const responses = await Promise.all(titles.map((title) => patch(product.id, a, { version: 1, title })));
    const statuses = responses.map((res) => res.status).sort();
    expect(statuses).toEqual([200, 409, 409, 409, 409]);
    const winner = responses.find((res) => res.status === 200);
    const stored = await row();
    expect(stored.version).toBe(2);
    expect(stored.title).toBe(winner?.body.title);
  });

  it('validates the PATCH body', async () => {
    const before = await row();
    const bodies: unknown[] = [
      {},
      { version: 1 },
      { title: 'sans version' },
      { version: '1', title: 'x' },
      { version: 0, title: 'x' },
      { version: 1.5, title: 'x' },
      { version: 1, price: '0.001' },
      { version: 1, price: '1000000.01' },
      { version: 1, title: '   ' },
    ];
    for (const body of bodies) {
      expect((await patch(product.id, a, body)).status, JSON.stringify(body)).toBe(400);
    }
    const inactive = await createCategory(prisma, { isActive: false });
    const res = await patch(product.id, a, { version: 1, categoryId: inactive.id });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ location: 'body', path: 'categoryId', code: 'invalid_value', message: 'Invalid value.' }]);
    expect(await row()).toEqual(before);
  });
});

describe('logical DELETE /api/v1/products/:id', () => {
  it('removes once (204), then answers 404 to the second removal (documented policy)', async () => {
    const conversation = await createConversation(prisma, { product, buyerId: c.user.id });
    const first = await remove(product.id, a);
    expect(first.status).toBe(204);
    expect(first.text).toBe('');
    const second = await remove(product.id, a);
    expect(second.status).toBe(404);
    expect(neutralError(second)).toEqual(neutralError(await remove(UNKNOWN_ID, a)));
    expect(await row()).toMatchObject({ status: 'REMOVED', version: 2 });
    // Logical removal: the row and its conversations stay.
    expect(await prisma.conversation.findUnique({ where: { id: conversation.id } })).not.toBeNull();
    expect(await ownIds(a, { status: 'REMOVED' })).toEqual([product.id]);
  });

  it('lets exactly one of two concurrent removals succeed', async () => {
    const statuses = (await Promise.all([remove(product.id, a), remove(product.id, a)])).map((res) => res.status).sort();
    expect(statuses).toEqual([204, 404]);
    expect(await row()).toMatchObject({ status: 'REMOVED', version: 2 });
  });

  it('makes a removed listing read-only for its owner and invisible to everyone else', async () => {
    expect((await remove(product.id, a)).status).toBe(204);
    const before = await row();
    expect((await patch(product.id, a, { version: before.version, title: 'retour' })).status).toBe(404);
    expect(await row()).toEqual(before);
    for (const member of [a, b, c, admin]) {
      expect((await request(app).get(`/api/v1/products/${product.id}`).set(member.auth)).status).toBe(404);
    }
    const list = await request(app).get('/api/v1/products').query({ limit: 100 });
    expect(list.body.items).toEqual([]);
  });
});
