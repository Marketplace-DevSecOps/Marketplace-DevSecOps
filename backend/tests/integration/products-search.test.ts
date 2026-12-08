import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Category, Product, User } from '../../src/generated/prisma/client.js';
import { collectPages, PRODUCT_DTO_KEYS, UNKNOWN_ID } from '../helpers/products.js';
import { buildTestApp } from '../helpers/testApp.js';
import { createCategory, createProduct, createTestPrisma, createUser, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
const { app } = buildTestApp({ prisma });
const BASE_TIME = new Date('2026-01-01T00:00:00.000Z').getTime();
const PRICES = ['5.00', '10.00', '10.00', '2.50'];

let seller: User;
let lamps: Category;
let chairs: Category;
let inactive: Category;
/** Publicly visible listings (12), with ties on createdAt (by 3) and on price. */
let visible: Product[];
let removed: Product;
let hidden: Product;

function search(query: Record<string, string | number> = {}) {
  return request(app).get('/api/v1/products').query(query);
}

const cents = (product: Product) => Math.round(Number(product.price) * 100);
const byId = (a: Product, b: Product) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Expected order of each sort, computed independently of the implementation. */
const EXPECTED_ORDER = {
  newest: (a: Product, b: Product) => b.createdAt.getTime() - a.createdAt.getTime() || byId(b, a),
  price_asc: (a: Product, b: Product) => cents(a) - cents(b) || byId(a, b),
  price_desc: (a: Product, b: Product) => cents(b) - cents(a) || byId(b, a),
} as const;

function idsInOrder(products: Product[], sort: keyof typeof EXPECTED_ORDER): string[] {
  return [...products].sort(EXPECTED_ORDER[sort]).map((product) => product.id);
}

function ids(res: request.Response): string[] {
  return (res.body.items as { id: string }[]).map((item) => item.id);
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  seller = await createUser(prisma);
  lamps = await createCategory(prisma, { label: 'Lampes' });
  chairs = await createCategory(prisma, { label: 'Chaises' });
  inactive = await createCategory(prisma, { label: 'Archivée', isActive: false });
  visible = [];
  for (let i = 0; i < 12; i += 1) {
    const isLamp = i % 2 === 0;
    visible.push(
      await createProduct(
        prisma,
        { sellerId: seller.id, categoryId: isLamp ? lamps.id : chairs.id },
        {
          title: isLamp ? `Lampe ${String(i)}` : `Chaise ${String(i)}`,
          description: i % 3 === 0 ? 'Style VINTAGE, laiton' : 'Moderne',
          price: PRICES[i % PRICES.length] ?? '1.00',
          createdAt: new Date(BASE_TIME + Math.floor(i / 3) * 1000),
        },
      ),
    );
  }
  removed = await createProduct(
    prisma,
    { sellerId: seller.id, categoryId: lamps.id },
    { title: 'Lampe retirée', description: 'vintage', status: 'REMOVED', createdAt: new Date(BASE_TIME + 60_000) },
  );
  hidden = await createProduct(
    prisma,
    { sellerId: seller.id, categoryId: inactive.id },
    { title: 'Lampe cachée', description: 'vintage', createdAt: new Date(BASE_TIME + 60_000) },
  );
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('GET /api/v1/products (API-05) visibility and defaults', () => {
  it('lists only active listings of active categories, newest first, as public DTOs', async () => {
    const res = await search();
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(Object.keys(res.body).sort()).toEqual(['items', 'nextCursor']);
    expect(ids(res)).toEqual(idsInOrder(visible, 'newest'));
    expect(ids(res)).not.toContain(removed.id);
    expect(ids(res)).not.toContain(hidden.id);
    expect(res.body.nextCursor).toBeNull();
    for (const item of res.body.items as Record<string, unknown>[]) {
      expect(Object.keys(item).sort()).toEqual(PRODUCT_DTO_KEYS);
    }
  });

  it('pages 20 items by default and accepts limit 1 to 100', async () => {
    for (let i = 0; i < 10; i += 1) {
      await createProduct(prisma, { sellerId: seller.id, categoryId: lamps.id });
    }
    const first = await search();
    expect(first.body.items).toHaveLength(20);
    expect(first.body.nextCursor).toEqual(expect.any(String));
    expect((await search({ limit: 100 })).body.items).toHaveLength(22);
    expect((await search({ limit: 1 })).body.items).toHaveLength(1);
  });

  it.each([['0'], ['101'], ['1000'], ['-1'], ['1.5'], ['abc'], ['']])('rejects limit=%s with 400 on query.limit', async (limit) => {
    const res = await search({ limit });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([expect.objectContaining({ location: 'query', path: 'limit' })]);
  });

  it('answers an empty page for an unknown or inactive category filter', async () => {
    for (const categoryId of [UNKNOWN_ID, inactive.id]) {
      const res = await search({ categoryId });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ items: [], nextCursor: null });
    }
  });

  it('hides a listing as soon as it is removed', async () => {
    const target = visible[0];
    if (target === undefined) throw new Error('fixture missing');
    expect(ids(await search({ limit: 100 }))).toContain(target.id);
    await prisma.product.update({ where: { id: target.id }, data: { status: 'REMOVED' } });
    expect(ids(await search({ limit: 100 }))).not.toContain(target.id);
    expect(ids(await search({ q: target.title }))).toEqual([]);
  });

  it('hides listings of a category deactivated after publication', async () => {
    await prisma.category.update({ where: { id: chairs.id }, data: { isActive: false } });
    const res = await search({ limit: 100 });
    expect(ids(res)).toEqual(idsInOrder(visible.filter((p) => p.categoryId === lamps.id), 'newest'));
  });
});

describe('GET /api/v1/products filters', () => {
  it('matches q literally and case-insensitively in the title or the description', async () => {
    expect(ids(await search({ q: 'LAMPE', limit: 100 })).sort()).toEqual(
      visible.filter((p) => p.title.startsWith('Lampe')).map((p) => p.id).sort(),
    );
    expect(ids(await search({ q: 'vintage', limit: 100 })).sort()).toEqual(
      visible.filter((p) => p.description.includes('VINTAGE')).map((p) => p.id).sort(),
    );
    expect(ids(await search({ q: '  chaise 11  ' }))).toEqual([visible[11]?.id]);
    expect(ids(await search({ q: 'introuvable' }))).toEqual([]);
  });

  it('applies inclusive price bounds', async () => {
    const res = await search({ minPrice: '5.00', maxPrice: '10.00', limit: 100 });
    expect(ids(res).sort()).toEqual(visible.filter((p) => cents(p) >= 500 && cents(p) <= 1000).map((p) => p.id).sort());
    expect(ids(await search({ minPrice: '10.00', maxPrice: '10.00', limit: 100 })).sort()).toEqual(
      visible.filter((p) => cents(p) === 1000).map((p) => p.id).sort(),
    );
    expect(ids(await search({ maxPrice: '2.49' }))).toEqual([]);
    expect(ids(await search({ minPrice: '10.01' }))).toEqual([]);
  });

  it('combines q, category, price range and sort', async () => {
    const query = { q: 'vintage', categoryId: lamps.id, minPrice: '5.00', maxPrice: '10.00', sort: 'price_asc' };
    const expected = visible.filter(
      (p) => p.description.includes('VINTAGE') && p.categoryId === lamps.id && cents(p) >= 500 && cents(p) <= 1000,
    );
    expect(expected.length).toBeGreaterThan(0);
    expect(expected.length).toBeLessThan(visible.length);
    const res = await search({ ...query, limit: 100 });
    expect(res.status).toBe(200);
    expect(ids(res)).toEqual(idsInOrder(expected, 'price_asc'));
    // The same filters hold on every page.
    const { ids: paged } = await collectPages(app, '/api/v1/products', { ...query, limit: 1 });
    expect(paged).toEqual(idsInOrder(expected, 'price_asc'));
  });

  it('rejects minPrice greater than maxPrice and malformed bounds', async () => {
    const reversed = await search({ minPrice: '10.01', maxPrice: '10.00' });
    expect(reversed.status).toBe(400);
    expect(reversed.body.error.details).toEqual([expect.objectContaining({ location: 'query', path: 'minPrice' })]);
    for (const price of ['10', '10.5', '1e3', '-1.00', '0.00', '1000000.01', 'abc']) {
      expect((await search({ minPrice: price })).status, price).toBe(400);
      expect((await search({ maxPrice: price })).status, price).toBe(400);
    }
  });

  it('rejects a blank, too long or unknown query parameter', async () => {
    expect((await search({ q: '   ' })).status).toBe(400);
    expect((await search({ q: 'x'.repeat(101) })).status).toBe(400);
    expect((await search({ q: 'x'.repeat(100) })).status).toBe(200);
    expect((await search({ q: '🚲'.repeat(100) })).status).toBe(200);
    expect((await search({ status: 'REMOVED' })).status).toBe(400);
    expect((await search({ sellerId: seller.id })).status).toBe(400);
  });
});

describe('GET /api/v1/products sort orders', () => {
  it.each(['newest', 'price_asc', 'price_desc'] as const)('sorts by %s with the id as tie-breaker', async (sort) => {
    const res = await search({ sort, limit: 100 });
    expect(res.status).toBe(200);
    expect(ids(res)).toEqual(idsInOrder(visible, sort));
  });

  it.each([['oldest'], ['price'], ['title'], ['createdAt'], ['NEWEST'], ['']])('rejects sort=%s', async (sort) => {
    const res = await search({ sort });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([expect.objectContaining({ location: 'query', path: 'sort' })]);
  });
});

describe('GET /api/v1/products pagination', () => {
  it.each(['newest', 'price_asc', 'price_desc'] as const)(
    'traverses every page of %s without duplicates or gaps, whatever the page size',
    async (sort) => {
      const expected = idsInOrder(visible, sort);
      for (const limit of [1, 2, 3, 5, 11, 12, 13]) {
        const { ids: received, pages } = await collectPages(app, '/api/v1/products', { sort, limit });
        expect(received, `limit ${String(limit)}`).toEqual(expected);
        expect(new Set(received).size).toBe(received.length);
        expect(pages).toBe(Math.max(1, Math.ceil(expected.length / limit)));
      }
    },
  );

  it('does not shift the next page when a listing is published between two pages', async () => {
    const first = await search({ limit: 4 });
    await createProduct(prisma, { sellerId: seller.id, categoryId: lamps.id }, { createdAt: new Date(BASE_TIME + 3_600_000) });
    const second = await search({ limit: 4, cursor: first.body.nextCursor as string });
    expect(ids(second)).toEqual(idsInOrder(visible, 'newest').slice(4, 8));
  });

  it('allows changing only the limit between pages', async () => {
    const first = await search({ sort: 'price_desc', q: 'e', limit: 2 });
    const next = await search({ sort: 'price_desc', q: 'e', limit: 5, cursor: first.body.nextCursor as string });
    expect(next.status).toBe(200);
    expect(ids(next)).toEqual(idsInOrder(visible, 'price_desc').slice(2, 7));
  });

  it('rejects a cursor replayed with another sort or other filters', async () => {
    const first = await search({ sort: 'newest', limit: 2 });
    const cursor = first.body.nextCursor as string;
    const variants: Record<string, string>[] = [
      { sort: 'price_asc' },
      { sort: 'price_desc' },
      { q: 'lampe' },
      { categoryId: lamps.id },
      { minPrice: '1.00' },
      { maxPrice: '100.00' },
    ];
    for (const variant of variants) {
      const res = await search({ limit: 2, cursor, ...variant });
      expect(res.status, JSON.stringify(variant)).toBe(400);
      expect(res.body.error.details).toEqual([
        { location: 'query', path: 'cursor', code: 'invalid_value', message: 'Invalid value.' },
      ]);
    }
    const priceCursor = (await search({ sort: 'price_asc', limit: 2 })).body.nextCursor as string;
    expect((await search({ limit: 2, cursor: priceCursor })).status).toBe(400);
  });

  it.each([
    ['not base64url', 'not a cursor!'],
    ['non-canonical base64url', `${Buffer.from('{}').toString('base64url')}x`],
    ['not JSON', Buffer.from('hello').toString('base64url')],
    ['JSON of the wrong shape', Buffer.from(JSON.stringify({ id: UNKNOWN_ID })).toString('base64url')],
    ['an extra field', Buffer.from(JSON.stringify({ s: 'newest', f: 'a'.repeat(22), k: '2026-01-01T00:00:00.000Z', id: UNKNOWN_ID, x: 1 })).toString('base64url')],
    ['a forged scope digest', Buffer.from(JSON.stringify({ s: 'newest', f: 'a'.repeat(22), k: '2026-01-01T00:00:00.000Z', id: UNKNOWN_ID })).toString('base64url')],
    ['513 characters', 'a'.repeat(513)],
  ])('rejects a cursor that is %s', async (_label, cursor) => {
    const res = await search({ cursor });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([expect.objectContaining({ location: 'query', path: 'cursor' })]);
  });

  it('rejects a cursor issued by the own-listings route', async () => {
    const ownCursor = Buffer.from(JSON.stringify({ f: 'a'.repeat(22), c: '2026-01-01T00:00:00.000Z', id: UNKNOWN_ID })).toString('base64url');
    expect((await search({ cursor: ownCursor })).status).toBe(400);
  });
});
