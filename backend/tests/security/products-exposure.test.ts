import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Category } from '../../src/generated/prisma/client.js';
import { OWN_PRODUCT_DTO_KEYS, PRODUCT_DTO_KEYS, productBody, signIn, type Member } from '../helpers/products.js';
import { buildTestApp } from '../helpers/testApp.js';
import { createCategory, createTestPrisma, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
const { app, logs } = buildTestApp({ prisma, captureLogs: true });
/** Unique marker placed in request bodies: bodies must never be logged. */
const BODY_MARKER = 'body-marker-7c1e9f';

let seller: Member;
let category: Category;

/** Everything a client can read from a response. */
function exposed(res: request.Response): string {
  return JSON.stringify({ body: res.body as unknown, headers: res.headers });
}

/** Seller data that no product response may contain. */
async function sellerSecrets(member: Member): Promise<string[]> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: member.user.id } });
  const session = await prisma.session.findFirstOrThrow({ where: { userId: user.id } });
  return [user.email, user.passwordHash, member.user.password, member.accessToken, session.refreshTokenHash];
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  seller = await signIn(app, 'Vendeur Public');
  // An ADMIN seller: the role must not leak through the public seller either.
  await prisma.user.update({ where: { id: seller.user.id }, data: { role: 'ADMIN' } });
  category = await createCategory(prisma);
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('product DTO exposure (API-05 to API-08)', () => {
  it('exposes exactly the documented fields and never the seller’s email, hash, role or session', async () => {
    const created = await request(app).post('/api/v1/products').set(seller.auth).send(productBody(category.id));
    expect(created.status).toBe(201);
    const id = created.body.id as string;
    const patched = await request(app).patch(`/api/v1/products/${id}`).set(seller.auth).send({ version: 1, price: '1300.00' });
    const own = await request(app).get('/api/v1/users/me/products').set(seller.auth);
    const list = await request(app).get('/api/v1/products');
    const detail = await request(app).get(`/api/v1/products/${id}`);

    const publicDtos = [...(list.body.items as Record<string, unknown>[]), detail.body as Record<string, unknown>];
    const ownDtos = [created.body, patched.body, ...(own.body.items as Record<string, unknown>[])] as Record<string, unknown>[];
    expect(publicDtos).toHaveLength(2);
    expect(ownDtos).toHaveLength(3);
    for (const dto of publicDtos) expect(Object.keys(dto).sort()).toEqual(PRODUCT_DTO_KEYS);
    for (const dto of ownDtos) expect(Object.keys(dto).sort()).toEqual(OWN_PRODUCT_DTO_KEYS);
    for (const dto of [...publicDtos, ...ownDtos]) {
      expect(dto.seller).toEqual({ id: seller.user.id, displayName: 'Vendeur Public' });
    }

    const secrets = await sellerSecrets(seller);
    for (const res of [created, patched, own, list, detail]) {
      const text = exposed(res);
      expect(text).not.toMatch(/passwordHash|refreshTokenHash|argon2|"email"|"role"|ADMIN|sessionId/);
      for (const secret of secrets) expect(text).not.toContain(secret);
    }
  });

  it('does not echo rejected input back in validation errors', async () => {
    const marker = `${BODY_MARKER}-${'x'.repeat(130)}`;
    const res = await request(app).post('/api/v1/products').set(seller.auth).send(productBody(category.id, { title: marker, sellerId: BODY_MARKER }));
    expect(res.status).toBe(400);
    expect(exposed(res)).not.toContain(BODY_MARKER);
  });
});

describe('product route logs', () => {
  it('contain no password, token, email, hash or request body', async () => {
    const created = await request(app)
      .post('/api/v1/products')
      .set(seller.auth)
      .send(productBody(category.id, { title: `Titre ${BODY_MARKER}`, description: `Description ${BODY_MARKER}` }));
    const id = created.body.id as string;
    await request(app).patch(`/api/v1/products/${id}`).set(seller.auth).send({ version: 1, description: `Nouvelle ${BODY_MARKER}` });
    await request(app).patch(`/api/v1/products/${id}`).set(seller.auth).send({ version: 1, title: 'conflit' });
    await request(app).post('/api/v1/products').set(seller.auth).send(productBody(category.id, { price: BODY_MARKER }));
    await request(app).get('/api/v1/users/me/products').set(seller.auth);
    await request(app).get(`/api/v1/products/${id}`).set('Authorization', `Bearer ${seller.accessToken}`);
    await request(app).delete(`/api/v1/products/${id}`).set(seller.auth);
    await request(app).delete(`/api/v1/products/${id}`).set(seller.auth);
    await request(app).post('/api/v1/products').send(productBody(category.id));

    const output = logs();
    // The product requests were logged, so the checks below are meaningful.
    expect(output).toContain(`/api/v1/products/${id}`);
    expect(output).toContain('/api/v1/users/me/products');
    for (const secret of await sellerSecrets(seller)) expect(output).not.toContain(secret);
    expect(output).not.toContain(BODY_MARKER);
    expect(output).not.toMatch(/\$argon2id\$/);
  });
});
