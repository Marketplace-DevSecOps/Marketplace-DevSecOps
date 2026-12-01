import type request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Category } from '../../src/generated/prisma/client.js';
import { listConversations, openConversation, publishProduct } from '../helpers/messaging.js';
import { signIn, type Member } from '../helpers/products.js';
import { buildTestApp } from '../helpers/testApp.js';
import { createCategory, createProduct, createTestPrisma, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
const { app } = buildTestApp({ prisma });

/** Seller of two listings. */
let a: Member;
/** Buyer in every conversation. */
let b: Member;
/** Third party, in no conversation. */
let c: Member;
/** Administrator, in no conversation: no exception for the role. */
let admin: Member;
/** Another seller, to show A does not see conversations it is not part of. */
let e: Member;
let category: Category;

async function listedIds(member: Member): Promise<string[]> {
  const res = await listConversations(app, member, { limit: 100 });
  expect(res.status).toBe(200);
  return (res.body.items as { id: string }[]).map((item) => item.id).sort();
}

async function openOrFail(member: Member, productId: string): Promise<string> {
  const res = await openConversation(app, member, productId);
  if (res.status !== 201) throw new Error(`open failed with ${String(res.status)}`);
  return res.body.id as string;
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  [a, b, c, admin, e] = [
    await signIn(app, 'A'),
    await signIn(app, 'B'),
    await signIn(app, 'C'),
    await signIn(app, 'Admin'),
    await signIn(app, 'E'),
  ];
  await prisma.user.update({ where: { id: admin.user.id }, data: { role: 'ADMIN' } });
  category = await createCategory(prisma);
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('GET /api/v1/conversations isolation (API-09)', () => {
  it('lists only the conversations the caller takes part in; C and the admin see none', async () => {
    const withA = [
      await openOrFail(b, await publishProduct(app, a, category.id, { title: 'A1' })),
      await openOrFail(b, await publishProduct(app, a, category.id, { title: 'A2' })),
    ];
    const withE = await openOrFail(b, await publishProduct(app, e, category.id, { title: 'E1' }));

    expect(await listedIds(a)).toEqual([...withA].sort());
    expect(await listedIds(e)).toEqual([withE]);
    expect(await listedIds(b)).toEqual([...withA, withE].sort());
    for (const outsider of [c, admin]) {
      const res = await listConversations(app, outsider);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ items: [], nextCursor: null });
    }
  });
});

describe('GET /api/v1/conversations pagination (API-09)', () => {
  /** Ids of B's 25 conversations in the expected order (updatedAt DESC, id DESC). */
  let expected: string[];

  beforeEach(async () => {
    for (let i = 0; i < 25; i += 1) {
      const product = await createProduct(prisma, { sellerId: a.user.id, categoryId: category.id });
      await openOrFail(b, product.id);
    }
    // Ties on updatedAt (groups of 3) so the id tie-breaker is exercised.
    const base = Date.now() + 3_600_000;
    const rows = await prisma.conversation.findMany({ select: { id: true }, orderBy: { id: 'asc' } });
    for (const [index, row] of rows.entries()) {
      const updatedAt = new Date(base + Math.floor(index / 3) * 1000);
      await prisma.$executeRaw`UPDATE "Conversation" SET "updatedAt" = ${updatedAt} WHERE "id" = ${row.id}::uuid`;
    }
    const stored = await prisma.conversation.findMany({ select: { id: true, updatedAt: true } });
    expected = stored
      .sort((x, y) => y.updatedAt.getTime() - x.updatedAt.getTime() || (y.id < x.id ? -1 : y.id > x.id ? 1 : 0))
      .map((row) => row.id);
  });

  it('pages 25 conversations as 10/10/5 in updatedAt DESC, id DESC order, without duplicates', async () => {
    const sizes: number[] = [];
    const ids: string[] = [];
    let cursor: string | null = null;
    do {
      const res: request.Response = await listConversations(app, b, { limit: 10, ...(cursor === null ? {} : { cursor }) });
      expect(res.status).toBe(200);
      const items = res.body.items as { id: string }[];
      sizes.push(items.length);
      ids.push(...items.map((item) => item.id));
      cursor = res.body.nextCursor as string | null;
    } while (cursor !== null && sizes.length < 10);

    expect(sizes).toEqual([10, 10, 5]);
    expect(new Set(ids).size).toBe(25);
    expect(ids).toEqual(expected);
  });

  it('refuses a cursor issued to another user (400)', async () => {
    const first = await listConversations(app, a, { limit: 10 });
    expect(first.status).toBe(200);
    const cursor = first.body.nextCursor as string;
    expect(typeof cursor).toBe('string');

    const replayed = await listConversations(app, b, { limit: 10, cursor });

    expect(replayed.status).toBe(400);
    expect(replayed.body.error.code).toBe('VALIDATION_ERROR');
    expect(replayed.body.error.details).toEqual([
      { location: 'query', path: 'cursor', code: 'invalid_value', message: 'Invalid value.' },
    ]);
  });

  it.each([
    ['a malformed cursor', { cursor: 'not*a*cursor' }],
    ['a cursor with a foreign shape', { cursor: Buffer.from('{"x":1}').toString('base64url') }],
    ['limit=101', { limit: 101 }],
    ['limit=0', { limit: 0 }],
  ])('refuses %s (400)', async (_case, query) => {
    const res = await listConversations(app, b, query);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
