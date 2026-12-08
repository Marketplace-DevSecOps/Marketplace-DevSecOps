import { randomUUID } from 'node:crypto';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Category } from '../../src/generated/prisma/client.js';
import {
  listConversations,
  listMessages,
  messagesPath,
  openConversationId,
  publishProduct,
  sendMessage,
} from '../helpers/messaging.js';
import { neutralError, signIn, UNKNOWN_ID, type Member } from '../helpers/products.js';
import { buildTestApp } from '../helpers/testApp.js';
import { createCategory, createTestPrisma, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
/** Rebuilt for every test: each app has its own quota store. */
let app: Express;

const PRIVATE_TEXT = 'Rendez-vous 12 rue des Lilas, code 4821';

/** Seller. */
let a: Member;
/** Buyer. */
let b: Member;
/** Third party, in no conversation. */
let c: Member;
/** Administrator, in no conversation: no exception for the role. */
let admin: Member;
let category: Category;
/** Conversation of A and B, with one message of B. */
let conversationId: string;

function messageCount(): Promise<number> {
  return prisma.message.count();
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  ({ app } = buildTestApp({ prisma }));
  [a, b, c, admin] = [
    await signIn(app, 'A'),
    await signIn(app, 'B'),
    await signIn(app, 'C'),
    await signIn(app, 'Admin'),
  ];
  await prisma.user.update({ where: { id: admin.user.id }, data: { role: 'ADMIN' } });
  category = await createCategory(prisma);
  conversationId = await openConversationId(app, b, await publishProduct(app, a, category.id));
  const sent = await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: PRIVATE_TEXT });
  expect(sent.status).toBe(201);
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('messages of a conversation the caller is not part of (API-10, API-11)', () => {
  it.each([
    ['C', () => c],
    ['the admin', () => admin],
  ])('GET answers %s the same 404 as an unknown conversation, without content', async (_who, outsider) => {
    const unknown = await listMessages(app, outsider(), UNKNOWN_ID);
    const res = await listMessages(app, outsider(), conversationId);

    expect(unknown.status).toBe(404);
    expect(res.status).toBe(404);
    expect(neutralError(res)).toEqual(neutralError(unknown));
    expect(res.headers['cache-control']).toBe('no-store');
    expect(JSON.stringify(res.body)).not.toContain(PRIVATE_TEXT);
  });

  it('GET with afterSeq or a participant cursor still answers 404 to C', async () => {
    await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: 'deuxième' });
    const page = await listMessages(app, b, conversationId, { limit: 1 });
    const cursor = page.body.nextCursor as string;
    expect(typeof cursor).toBe('string');

    expect((await listMessages(app, c, conversationId, { afterSeq: 0 })).status).toBe(404);
    expect((await listMessages(app, c, conversationId, { cursor })).status).toBe(404);
  });

  it.each([
    ['C', () => c],
    ['the admin', () => admin],
  ])('POST answers %s the same 404 as an unknown conversation and stores nothing', async (_who, outsider) => {
    const body = { clientMessageId: randomUUID(), body: 'intrusion' };
    const unknown = await sendMessage(app, outsider(), UNKNOWN_ID, body);
    const res = await sendMessage(app, outsider(), conversationId, body);

    expect(unknown.status).toBe(404);
    expect(res.status).toBe(404);
    expect(neutralError(res)).toEqual(neutralError(unknown));
    expect(JSON.stringify(res.body)).not.toContain(PRIVATE_TEXT);
    expect(await messageCount()).toBe(1);
  });

  it("C replaying B's clientMessageId learns nothing (404, not 200 or 409)", async () => {
    const original = await prisma.message.findFirstOrThrow({ select: { clientMessageId: true } });

    const res = await sendMessage(app, c, conversationId, { clientMessageId: original.clientMessageId, body: PRIVATE_TEXT });

    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toContain(PRIVATE_TEXT);
  });

  it("C's refused sends consume no quota (35 times 404, then C can still send in its own conversation)", async () => {
    for (let i = 0; i < 35; i += 1) {
      const res = await sendMessage(app, c, conversationId, { clientMessageId: randomUUID(), body: `x${String(i)}` });
      expect(res.status).toBe(404);
    }
    const own = await openConversationId(app, c, await publishProduct(app, a, category.id, { title: 'Pour C' }));

    const res = await sendMessage(app, c, own, { clientMessageId: randomUUID(), body: 'Bonjour' });

    expect(res.status).toBe(201);
    expect(await prisma.message.count({ where: { conversationId } })).toBe(1);
  });

  it('GET /conversations of C and the admin shows neither the conversation nor its last message', async () => {
    for (const outsider of [c, admin]) {
      const res = await listConversations(app, outsider);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ items: [], nextCursor: null });
      expect(JSON.stringify(res.body)).not.toContain(PRIVATE_TEXT);
    }
  });
});

describe('sender spoofing', () => {
  it('refuses senderId in the body (400): B cannot send as A', async () => {
    const res = await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: 'Signé A', senderId: a.user.id });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await prisma.message.count({ where: { senderId: a.user.id } })).toBe(0);
  });

  it('refuses conversationId in the body (400): the target comes from the path', async () => {
    const res = await sendMessage(app, c, UNKNOWN_ID, { clientMessageId: randomUUID(), body: 'x', conversationId });

    expect(res.status).toBe(400);
    expect(await messageCount()).toBe(1);
  });

  it('stores the session user as sender', async () => {
    const res = await sendMessage(app, a, conversationId, { clientMessageId: randomUUID(), body: 'De A' });

    expect(res.status).toBe(201);
    expect(res.body.senderId).toBe(a.user.id);
    const row = await prisma.message.findUniqueOrThrow({ where: { id: res.body.id as string } });
    expect(row.senderId).toBe(a.user.id);
  });
});

describe('authentication and path validation', () => {
  it('answers 401 without a session, before validating the path', async () => {
    const get = await request(app).get(messagesPath('not-a-uuid'));
    const post = await request(app).post(messagesPath(conversationId)).send({ clientMessageId: randomUUID(), body: 'x' });

    expect(get.status).toBe(401);
    expect(post.status).toBe(401);
    expect(await messageCount()).toBe(1);
  });

  it('answers 400 to a malformed conversation id', async () => {
    const res = await sendMessage(app, b, 'not-a-uuid', { clientMessageId: randomUUID(), body: 'x' });

    expect(res.status).toBe(400);
  });
});
