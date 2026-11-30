import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Category, User } from '../../src/generated/prisma/client.js';
import { buildTestApp } from '../helpers/testApp.js';
import { createCategory, createProduct, createTestPrisma, createUser, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
const { app } = buildTestApp({ prisma });

/** Classic SQL injection payloads, plus LIKE and Postgres-specific ones. */
const SQL_CORPUS = [
  "' OR 1=1 --",
  "' OR '1'='1",
  '" OR ""="',
  "'; DROP TABLE \"Product\"; --",
  "'; UPDATE \"Product\" SET status = 'ACTIVE'; --",
  "1' UNION SELECT email, \"passwordHash\" FROM \"User\" --",
  "%' OR '1'='1",
  "admin'--",
  '1; SELECT pg_sleep(5)',
  "' || (SELECT pg_sleep(5)) || '",
  '$1',
  '\\',
  "\\'; --",
  "') OR ('a'='a",
  '/* comment */ OR 1=1',
];

let seller: User;
let category: Category;

function search(query: Record<string, string | number>) {
  return request(app).get('/api/v1/products').query(query);
}

async function tableState() {
  const [products, users, removed] = await Promise.all([
    prisma.product.findMany({ orderBy: { id: 'asc' } }),
    prisma.user.count(),
    prisma.product.count({ where: { status: 'REMOVED' } }),
  ]);
  return { products, users, removed };
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  seller = await createUser(prisma);
  category = await createCategory(prisma);
  await createProduct(prisma, { sellerId: seller.id, categoryId: category.id }, { title: 'Lampe de bureau', price: '25.00' });
  await createProduct(prisma, { sellerId: seller.id, categoryId: category.id }, { title: 'Remise 50% off', price: '40.00' });
  await createProduct(prisma, { sellerId: seller.id, categoryId: category.id }, { title: 'snake_case mug', price: '7.50' });
  await createProduct(prisma, { sellerId: seller.id, categoryId: category.id }, { title: 'C:\\temp poster', price: '3.00' });
  await createProduct(prisma, { sellerId: seller.id, categoryId: category.id }, { title: 'Retirée', status: 'REMOVED' });
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('SQL injection on GET /api/v1/products', () => {
  it.each(SQL_CORPUS)('treats q=%s as literal text', async (payload) => {
    const before = await tableState();
    const started = Date.now();
    const res = await search({ q: payload, limit: 100 });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(res.status).toBe(200);
    // Only listings whose text literally contains the payload may come back.
    for (const item of res.body.items as { title: string; description: string }[]) {
      expect(`${item.title}\n${item.description}`.toLowerCase()).toContain(payload.trim().toLowerCase());
    }
    expect(res.body.items.length).toBeLessThanOrEqual(1);
    expect(await tableState()).toEqual(before);
  });

  it.each(SQL_CORPUS)('refuses sort=%s instead of interpolating it', async (payload) => {
    const before = await tableState();
    const res = await search({ sort: payload });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([expect.objectContaining({ location: 'query', path: 'sort' })]);
    expect(await tableState()).toEqual(before);
  });

  it.each(SQL_CORPUS)('refuses categoryId=%s', async (payload) => {
    const res = await search({ categoryId: payload });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([expect.objectContaining({ location: 'query', path: 'categoryId' })]);
  });

  it.each(SQL_CORPUS)('refuses minPrice and maxPrice=%s', async (payload) => {
    expect((await search({ minPrice: payload })).status).toBe(400);
    expect((await search({ maxPrice: payload })).status).toBe(400);
  });

  it('refuses injection inside a forged cursor key', async () => {
    for (const k of ["2026-01-01' OR 1=1 --", "1.00' OR '1'='1", '0; DROP TABLE "Product"']) {
      for (const s of ['newest', 'price_asc']) {
        const cursor = Buffer.from(JSON.stringify({ s, f: 'a'.repeat(22), k, id: '7d0f2b4e-0c5a-4f7e-9b1d-2a3c4d5e6f70' })).toString('base64url');
        const res = await search({ sort: s, cursor });
        expect(res.status).toBe(400);
        expect(res.body.error.details).toEqual([expect.objectContaining({ location: 'query', path: 'cursor' })]);
      }
    }
  });

  it('keeps LIKE wildcards literal', async () => {
    const titles = async (q: string) => ((await search({ q })).body.items as { title: string }[]).map((item) => item.title);
    expect(await titles('%')).toEqual(['Remise 50% off']);
    expect(await titles('_')).toEqual(['snake_case mug']);
    expect(await titles('\\')).toEqual(['C:\\temp poster']);
    expect(await titles('%%')).toEqual([]);
    expect(await titles('L%e')).toEqual([]);
    expect(await titles('L_mpe')).toEqual([]);
  });

  it('refuses repeated or nested parameters (no operator objects)', async () => {
    const paths = [
      '/api/v1/products?q=a&q=b',
      '/api/v1/products?sort=newest&sort=price_asc',
      '/api/v1/products?q[$ne]=x',
      '/api/v1/products?categoryId[]=x',
      '/api/v1/products?minPrice[gt]=0',
    ];
    for (const path of paths) {
      const res = await request(app).get(path);
      expect(res.status, path).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('refuses control characters in q (NUL would otherwise reach PostgreSQL)', async () => {
    for (const q of ['a\u0000b', 'lampe\u0007', 'a\tb', 'a\nb', 'a\u007fb']) {
      const res = await search({ q });
      expect(res.status, JSON.stringify(q)).toBe(400);
      expect(res.body.error.details).toEqual([expect.objectContaining({ location: 'query', path: 'q' })]);
    }
  });

  it('never answers 500 to the corpus on any product route parameter', async () => {
    for (const payload of SQL_CORPUS) {
      const encoded = encodeURIComponent(payload);
      const detail = await request(app).get(`/api/v1/products/${encoded}`);
      expect(detail.status, payload).not.toBe(500);
      expect([400, 404]).toContain(detail.status);
    }
  });
});
