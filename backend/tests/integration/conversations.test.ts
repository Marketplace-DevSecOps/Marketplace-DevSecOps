import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Category } from '../../src/generated/prisma/client.js';
import {
  CONVERSATION_DTO_KEYS,
  listConversations,
  mobileConversationSchema,
  openConversation,
  publishProduct,
} from '../helpers/messaging.js';
import { neutralError, signIn, UNKNOWN_ID, type Member } from '../helpers/products.js';
import { buildTestApp } from '../helpers/testApp.js';
import { createCategory, createTestPrisma, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
const { app } = buildTestApp({ prisma });

/** Seller of the listing. */
let a: Member;
/** Buyer. */
let b: Member;
let category: Category;
/** A's active listing. */
let productId: string;

function conversationRows() {
  return prisma.conversation.findMany({ include: { participants: true } });
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  [a, b] = [await signIn(app, 'Vendeur A'), await signIn(app, 'Acheteur B')];
  category = await createCategory(prisma);
  productId = await publishProduct(app, a, category.id);
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('POST /api/v1/conversations (API-09)', () => {
  it('creates the conversation (201), then returns the same one (200)', async () => {
    const created = await openConversation(app, b, productId);
    const again = await openConversation(app, b, productId);

    expect(created.status).toBe(201);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(created.body);
    expect(created.headers['cache-control']).toBe('no-store');
    expect(again.headers['cache-control']).toBe('no-store');
  });

  it('returns exactly the ConversationDto keys, accepted by the strict mobile schema', async () => {
    const res = await openConversation(app, b, productId);

    expect(Object.keys(res.body as object).sort()).toEqual(CONVERSATION_DTO_KEYS);
    expect(mobileConversationSchema.safeParse(res.body).success).toBe(true);
    expect(res.body).toMatchObject({
      productId,
      buyer: { id: b.user.id, displayName: 'Acheteur B' },
      seller: { id: a.user.id, displayName: 'Vendeur A' },
      lastMessageSeq: 0,
      lastMessage: null,
    });
    expect(Object.keys(res.body.buyer as object).sort()).toEqual(['displayName', 'id']);
    expect(Object.keys(res.body.seller as object).sort()).toEqual(['displayName', 'id']);
    expect(res.body.updatedAt).toBe(res.body.createdAt);
  });

  it('turns 20 concurrent POSTs into one conversation with exactly two participant rows', async () => {
    const responses = await Promise.all(Array.from({ length: 20 }, () => openConversation(app, b, productId)));

    const statuses = responses.map((res) => res.status).sort();
    // One 201 and nineteen 200.
    expect(statuses).toEqual([...Array<number>(19).fill(200), 201]);
    expect(new Set(responses.map((res) => res.body.id as string)).size).toBe(1);

    const rows = await conversationRows();
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(row?.sellerId).toBe(a.user.id);
    expect(row?.buyerId).toBe(b.user.id);
    expect(row?.participants.map(({ userId, role }) => ({ userId, role })).sort((x, y) => x.role.localeCompare(y.role))).toEqual([
      { userId: b.user.id, role: 'BUYER' },
      { userId: a.user.id, role: 'SELLER' },
    ]);
    expect(await prisma.conversationParticipant.count()).toBe(2);
  });

  it('refuses a conversation with oneself about one\'s own listing (403) and writes nothing', async () => {
    const res = await openConversation(app, a, productId);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(await prisma.conversation.count()).toBe(0);
    expect(await prisma.conversationParticipant.count()).toBe(0);
  });

  it('answers the same 404 for an unknown, a removed and an inactive-category listing', async () => {
    const removedId = await publishProduct(app, a, category.id, { title: 'Retirée' });
    expect((await request(app).delete(`/api/v1/products/${removedId}`).set(a.auth)).status).toBe(204);
    const archived = await createCategory(prisma);
    const hiddenId = await publishProduct(app, a, archived.id, { title: 'Catégorie archivée' });
    await prisma.category.update({ where: { id: archived.id }, data: { isActive: false } });

    const responses = [
      await openConversation(app, b, UNKNOWN_ID),
      await openConversation(app, b, removedId),
      await openConversation(app, b, hiddenId),
    ];

    for (const res of responses) {
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
    const [unknown, ...others] = responses.map(neutralError);
    for (const body of others) expect(body).toEqual(unknown);
    expect(await prisma.conversation.count()).toBe(0);
  });

  it('refuses new contact about a listing removed after the conversation, which stays listed for both', async () => {
    const created = await openConversation(app, b, productId);
    expect(created.status).toBe(201);
    expect((await request(app).delete(`/api/v1/products/${productId}`).set(a.auth)).status).toBe(204);

    const again = await openConversation(app, b, productId);
    expect(again.status).toBe(404);
    expect(again.body.error.code).toBe('NOT_FOUND');

    for (const member of [a, b]) {
      const list = await listConversations(app, member);
      expect(list.status).toBe(200);
      expect((list.body.items as { id: string }[]).map((item) => item.id)).toEqual([created.body.id]);
    }
  });

  it.each([
    ['sellerId', { sellerId: UNKNOWN_ID }],
    ['buyerId', { buyerId: UNKNOWN_ID }],
    ['participants', { participants: [UNKNOWN_ID] }],
  ])('refuses an extra %s field (strict body) and writes nothing', async (_field, extra) => {
    const res = await request(app)
      .post('/api/v1/conversations')
      .set(b.auth)
      .send({ productId, ...extra });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await prisma.conversation.count()).toBe(0);
  });

  it.each([
    ['a malformed productId', { productId: 'not-a-uuid' }],
    ['a missing productId', {}],
  ])('refuses %s (400)', async (_case, body) => {
    const res = await request(app).post('/api/v1/conversations').set(b.auth).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('requires a session (401)', async () => {
    const res = await request(app).post('/api/v1/conversations').send({ productId });

    expect(res.status).toBe(401);
    expect(await prisma.conversation.count()).toBe(0);
  });
});

describe('GET /api/v1/conversations (API-09)', () => {
  it('lists the conversation for both participants with the same DTO, never cached', async () => {
    const created = await openConversation(app, b, productId);

    for (const member of [a, b]) {
      const res = await listConversations(app, member);
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body).toEqual({ items: [created.body], nextCursor: null });
      expect(mobileConversationSchema.safeParse(res.body.items[0]).success).toBe(true);
    }
  });

  it('requires a session (401)', async () => {
    const res = await request(app).get('/api/v1/conversations');

    expect(res.status).toBe(401);
  });
});
