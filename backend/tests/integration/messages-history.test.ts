import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMessaging } from '../../src/app/messaging.js';
import {
  listConversations,
  listMessages,
  messagesPath,
  mobileMessageSchema,
  openConversationId,
  publishProduct,
} from '../helpers/messaging.js';
import { collectPages, signIn, type Member } from '../helpers/products.js';
import { buildTestApp } from '../helpers/testApp.js';
import { createCategory, createTestPrisma, truncateAll } from '../helpers/testDb.js';

// The fixtures are built once: every test of this file only reads.
const prisma = createTestPrisma();
const { app } = buildTestApp({ prisma });
/** Separate composition used to seed: the service itself has no quota. */
const seeding = createMessaging(prisma);

const HISTORY_SIZE = 205;

/** Seller of the listings. */
let a: Member;
/** Buyer. */
let b: Member;
/** Conversation with HISTORY_SIZE messages, alternating senders. */
let conversationId: string;
/** Second conversation of B with three messages. */
let otherConversationId: string;
/** Message ids of the main conversation, seq ASC. */
let expectedIds: string[];

function seqs(res: request.Response): number[] {
  return (res.body.items as { seq: number }[]).map((item) => item.seq);
}

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

async function seed(conversation: string, count: number): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    const sender = i % 2 === 0 ? b : a;
    await seeding.messages.send({
      senderId: sender.user.id,
      conversationId: conversation,
      clientMessageId: randomUUID(),
      body: `Message ${String(i + 1)}`,
    });
  }
}

beforeAll(async () => {
  await prisma.$connect();
  await truncateAll(prisma);
  [a, b] = [await signIn(app, 'Vendeur A'), await signIn(app, 'Acheteur B')];
  const category = await createCategory(prisma);
  conversationId = await openConversationId(app, b, await publishProduct(app, a, category.id, { title: 'Annonce 1' }));
  otherConversationId = await openConversationId(app, b, await publishProduct(app, a, category.id, { title: 'Annonce 2' }));
  await seed(conversationId, HISTORY_SIZE);
  await seed(otherConversationId, 3);
  const rows = await prisma.message.findMany({ where: { conversationId }, orderBy: { seq: 'asc' }, select: { id: true } });
  expectedIds = rows.map((row) => row.id);
}, 60_000);

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('GET /api/v1/conversations/:id/messages (API-10)', () => {
  it('pages 205 messages as 100/100/5 in seq ASC order, without duplicates', async () => {
    const sizes: number[] = [];
    const all: number[] = [];
    let cursor: string | null = null;
    do {
      const res: request.Response = await listMessages(app, b, conversationId, {
        limit: 100,
        ...(cursor === null ? {} : { cursor }),
      });
      expect(res.status).toBe(200);
      sizes.push(res.body.items.length as number);
      all.push(...seqs(res));
      cursor = res.body.nextCursor as string | null;
    } while (cursor !== null && sizes.length < 10);

    expect(sizes).toEqual([100, 100, 5]);
    expect(all).toEqual(range(1, HISTORY_SIZE));

    const { ids, pages } = await collectPages(app, messagesPath(conversationId), { limit: 100 }, b.auth);
    expect(pages).toBe(3);
    expect(ids).toEqual(expectedIds);
  });

  it('serves the same history to both participants, every item accepted by the mobile schema', async () => {
    const fromA = await listMessages(app, a, conversationId, { limit: 100 });
    const fromB = await listMessages(app, b, conversationId, { limit: 100 });

    expect(fromA.status).toBe(200);
    expect(fromA.headers['cache-control']).toBe('no-store');
    expect(fromA.body).toEqual(fromB.body);
    for (const item of fromA.body.items as unknown[]) expect(mobileMessageSchema.safeParse(item).success).toBe(true);
  });

  it('returns 20 messages by default, from seq 1', async () => {
    const res = await listMessages(app, b, conversationId);

    expect(res.status).toBe(200);
    expect(seqs(res)).toEqual(range(1, 20));
    expect(typeof res.body.nextCursor).toBe('string');
  });

  it('resyncs after afterSeq=150: 151..205 and no next page', async () => {
    const res = await listMessages(app, b, conversationId, { afterSeq: 150, limit: 100 });

    expect(res.status).toBe(200);
    expect(seqs(res)).toEqual(range(151, HISTORY_SIZE));
    expect(res.body.nextCursor).toBeNull();
  });

  it('continues an afterSeq listing with its cursor', async () => {
    const first = await listMessages(app, b, conversationId, { afterSeq: 10, limit: 5 });
    const next = await listMessages(app, b, conversationId, { cursor: first.body.nextCursor as string, limit: 5 });

    expect(seqs(first)).toEqual(range(11, 15));
    expect(seqs(next)).toEqual(range(16, 20));
  });

  it('treats afterSeq=0 as no afterSeq', async () => {
    const zero = await listMessages(app, b, conversationId, { afterSeq: 0 });
    const none = await listMessages(app, b, conversationId);

    expect(zero.body).toEqual(none.body);
  });

  it.each([HISTORY_SIZE, HISTORY_SIZE + 1000, 2147483647])('returns an empty page after the last seq (afterSeq=%i)', async (after) => {
    const res = await listMessages(app, b, conversationId, { afterSeq: after });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [], nextCursor: null });
  });

  it('refuses cursor and afterSeq together (400 on afterSeq)', async () => {
    const first = await listMessages(app, b, conversationId, { limit: 5 });

    const res = await listMessages(app, b, conversationId, { cursor: first.body.nextCursor as string, afterSeq: 3 });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([
      { location: 'query', path: 'afterSeq', code: 'custom', message: 'Invalid value.' },
    ]);
  });

  it.each(['-1', '', '1.5', '+1', '01', 'abc', '2147483648'])('refuses afterSeq=%j (400)', async (value) => {
    const res = await listMessages(app, b, conversationId, { afterSeq: value });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('refuses a repeated afterSeq (400)', async () => {
    const res = await request(app).get(`${messagesPath(conversationId)}?afterSeq=1&afterSeq=2`).set(b.auth);

    expect(res.status).toBe(400);
  });

  it('refuses a cursor issued for another conversation (400)', async () => {
    const other = await listMessages(app, b, otherConversationId, { limit: 1 });
    expect(typeof other.body.nextCursor).toBe('string');

    const res = await listMessages(app, b, conversationId, { cursor: other.body.nextCursor as string });

    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([
      { location: 'query', path: 'cursor', code: 'invalid_value', message: 'Invalid value.' },
    ]);
  });

  it('refuses a GET /conversations cursor (400)', async () => {
    const inbox = await listConversations(app, b, { limit: 1 });
    expect(typeof inbox.body.nextCursor).toBe('string');

    const res = await listMessages(app, b, conversationId, { cursor: inbox.body.nextCursor as string });

    expect(res.status).toBe(400);
  });

  it.each([
    ['a malformed cursor', { cursor: 'not*a*cursor' }],
    ['a cursor with a foreign shape', { cursor: Buffer.from('{"x":1}').toString('base64url') }],
    ['a cursor at seq 0', { cursor: Buffer.from('{"f":"aaaaaaaaaaaaaaaaaaaaaa","s":0}').toString('base64url') }],
    ['limit=101', { limit: 101 }],
    ['limit=0', { limit: 0 }],
    ['an unknown parameter', { before: 10 }],
  ])('refuses %s (400)', async (_case, query) => {
    const res = await listMessages(app, b, conversationId, query);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('refuses a malformed conversation id (400)', async () => {
    const res = await listMessages(app, b, 'not-a-uuid');

    expect(res.status).toBe(400);
  });
});
