import { randomUUID } from 'node:crypto';
import type { Express } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ERROR_CATALOGUE } from '../../src/contracts/errors.js';
import type { Category } from '../../src/generated/prisma/client.js';
import { MAX_SEQ } from '../../src/modules/messages/messages.schemas.js';
import {
  listConversations,
  MESSAGE_DTO_KEYS,
  mobileConversationSchema,
  mobileMessageSchema,
  openConversationId,
  publishProduct,
  sendMessage,
} from '../helpers/messaging.js';
import { neutralError, signIn, type Member } from '../helpers/products.js';
import { buildTestApp } from '../helpers/testApp.js';
import { createCategory, createTestPrisma, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
/** Rebuilt for every test: each app has its own quota store. */
let app: Express;

/** Seller of the listing. */
let a: Member;
/** Buyer. */
let b: Member;
let category: Category;
/** Conversation of B about A's listing. */
let conversationId: string;

function messageRows() {
  return prisma.message.findMany({ orderBy: { seq: 'asc' } });
}

async function lastMessageSeq(id: string = conversationId): Promise<number> {
  const row = await prisma.conversation.findUniqueOrThrow({ where: { id }, select: { lastMessageSeq: true } });
  return row.lastMessageSeq;
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  ({ app } = buildTestApp({ prisma }));
  [a, b] = [await signIn(app, 'Vendeur A'), await signIn(app, 'Acheteur B')];
  category = await createCategory(prisma);
  conversationId = await openConversationId(app, b, await publishProduct(app, a, category.id));
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('POST /api/v1/conversations/:id/messages (API-11)', () => {
  it('stores the message (201) and returns exactly the MessageDto, accepted by the mobile schema', async () => {
    const key = randomUUID();
    const res = await sendMessage(app, b, conversationId, { clientMessageId: key, body: 'Bonjour, toujours dispo ?' });

    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(Object.keys(res.body as object).sort()).toEqual(MESSAGE_DTO_KEYS);
    expect(mobileMessageSchema.safeParse(res.body).success).toBe(true);
    expect(res.body).toMatchObject({
      conversationId,
      senderId: b.user.id,
      clientMessageId: key,
      body: 'Bonjour, toujours dispo ?',
      seq: 1,
    });
    expect(await messageRows()).toHaveLength(1);
    expect(await lastMessageSeq()).toBe(1);
  });

  it('lowercases the clientMessageId', async () => {
    const key = randomUUID();
    const res = await sendMessage(app, b, conversationId, { clientMessageId: key.toUpperCase(), body: 'x' });

    expect(res.status).toBe(201);
    expect(res.body.clientMessageId).toBe(key);
  });

  it('replays an identical send (200) with the same id, seq and createdAt, without a second row', async () => {
    const body = { clientMessageId: randomUUID(), body: 'Je prends.' };
    const first = await sendMessage(app, b, conversationId, body);
    const replay = await sendMessage(app, b, conversationId, body);

    expect(first.status).toBe(201);
    expect(replay.status).toBe(200);
    expect(replay.headers['cache-control']).toBe('no-store');
    expect(replay.body).toEqual(first.body);
    expect(await messageRows()).toHaveLength(1);
    expect(await lastMessageSeq()).toBe(1);
  });

  it('refuses the same key with another body (409) without returning any message content', async () => {
    const key = randomUUID();
    await sendMessage(app, b, conversationId, { clientMessageId: key, body: 'Texte original privé' });

    const res = await sendMessage(app, b, conversationId, { clientMessageId: key, body: 'Autre texte' });

    expect(res.status).toBe(409);
    expect(neutralError(res)).toEqual({ code: 'CONFLICT', message: ERROR_CATALOGUE.CONFLICT.message });
    expect(JSON.stringify(res.body)).not.toContain('Texte original');
    expect(JSON.stringify(res.body)).not.toContain('Autre texte');
    expect(await messageRows()).toHaveLength(1);
  });

  it('refuses the same key in another conversation of the same sender (409)', async () => {
    const other = await openConversationId(app, b, await publishProduct(app, a, category.id, { title: 'Autre annonce' }));
    const body = { clientMessageId: randomUUID(), body: 'Même texte' };
    expect((await sendMessage(app, b, conversationId, body)).status).toBe(201);

    const res = await sendMessage(app, b, other, body);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect(await lastMessageSeq(other)).toBe(0);
  });

  it('scopes keys to the sender: the other participant can use the same key (201)', async () => {
    const key = randomUUID();
    const fromB = await sendMessage(app, b, conversationId, { clientMessageId: key, body: 'De B' });
    const fromA = await sendMessage(app, a, conversationId, { clientMessageId: key, body: 'De A' });

    expect(fromB.status).toBe(201);
    expect(fromA.status).toBe(201);
    expect(fromA.body).toMatchObject({ senderId: a.user.id, seq: 2 });
    expect(fromA.body.id).not.toBe(fromB.body.id);
  });

  it('turns 20 concurrent identical sends into one row: one 201, nineteen 200, lastMessageSeq 1', async () => {
    const body = { clientMessageId: randomUUID(), body: 'Envoi répété' };
    const responses = await Promise.all(Array.from({ length: 20 }, () => sendMessage(app, b, conversationId, body)));

    expect(responses.map((res) => res.status).sort()).toEqual([...Array<number>(19).fill(200), 201]);
    expect(new Set(responses.map((res) => res.body.id as string)).size).toBe(1);
    expect(new Set(responses.map((res) => res.body.seq as number))).toEqual(new Set([1]));
    expect(await messageRows()).toHaveLength(1);
    expect(await lastMessageSeq()).toBe(1);
  });

  it('gives 20 concurrent distinct sends (10 by A, 10 by B) the seqs 1..20 without gap', async () => {
    const responses = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        sendMessage(app, i % 2 === 0 ? a : b, conversationId, { clientMessageId: randomUUID(), body: `Message ${String(i)}` }),
      ),
    );

    expect(responses.every((res) => res.status === 201)).toBe(true);
    const seqs = responses.map((res) => res.body.seq as number).sort((x, y) => x - y);
    expect(seqs).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    const rows = await messageRows();
    expect(rows.map((row) => row.seq)).toEqual(seqs);
    expect(rows.filter((row) => row.senderId === a.user.id)).toHaveLength(10);
    expect(await lastMessageSeq()).toBe(20);

    // The inbox shows the last message, consistent with the mobile refine.
    const inbox = await listConversations(app, a);
    const conversation = (inbox.body.items as { id: string }[]).find((item) => item.id === conversationId);
    expect(mobileConversationSchema.safeParse(conversation).success).toBe(true);
    expect(conversation).toMatchObject({ lastMessageSeq: 20, lastMessage: { seq: 20, id: rows.at(-1)?.id } });
  });

  it('normalizes the body (CRLF and CR to LF, trimmed); a replay of the raw text matches', async () => {
    const body = { clientMessageId: randomUUID(), body: '  ligne 1\r\nligne 2\rligne 3 \n ' };
    const first = await sendMessage(app, b, conversationId, body);
    const replay = await sendMessage(app, b, conversationId, body);

    expect(first.status).toBe(201);
    expect(first.body.body).toBe('ligne 1\nligne 2\nligne 3');
    expect(replay.status).toBe(200);
    expect((await messageRows())[0]?.body).toBe('ligne 1\nligne 2\nligne 3');
  });

  it('accepts 2000 code points and refuses 2001 (400) without storing anything', async () => {
    const ok = await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: '😀'.repeat(2000) });
    const tooLong = await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: 'é'.repeat(2001) });

    expect(ok.status).toBe(201);
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.error.code).toBe('VALIDATION_ERROR');
    expect(await messageRows()).toHaveLength(1);
  });

  it.each([
    ['an empty body', ''],
    ['a whitespace-only body', ' \r\n\t '],
    ['a body with NUL', 'a\u0000b'],
    // Would be stored as U+FFFD, so a replay would get 409.
    ['a body with a lone surrogate', 'a\ud800b'],
  ])('refuses %s (400)', async (_case, text) => {
    const res = await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: text });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await messageRows()).toHaveLength(0);
  });

  it('refuses a body under 2000 code points whose JSON exceeds 8 KiB (413), before validation', async () => {
    // 2000 code points; each U+0001 serializes as a 6-byte \u0001 escape.
    const text = 'a' + '\u0001'.repeat(1998) + 'a';
    const res = await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: text });

    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(await messageRows()).toHaveLength(0);
  });

  it('accepts the same kind of body when its JSON fits in 8 KiB', async () => {
    const text = 'a' + '\u0001'.repeat(1000) + 'a';
    const res = await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: text });

    expect(res.status).toBe(201);
    expect(res.body.body).toBe(text);
  });

  it('refuses a request over 64 KiB (413)', async () => {
    const res = await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: 'x'.repeat(70_000) });

    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(await messageRows()).toHaveLength(0);
  });

  it.each([
    ['senderId', () => ({ senderId: a.user.id })],
    ['seq', () => ({ seq: 7 })],
    ['id', () => ({ id: randomUUID() })],
    ['conversationId', () => ({ conversationId })],
    ['createdAt', () => ({ createdAt: new Date().toISOString() })],
  ])('refuses the extra field %s (400) without storing anything', async (_field, extra) => {
    const res = await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: 'x', ...extra() });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await messageRows()).toHaveLength(0);
  });

  it.each([
    ['a missing clientMessageId', { body: 'x' }],
    ['a missing body', { clientMessageId: '3f2504e0-4f89-41d3-9a0c-0305e82c3301' }],
    ['a UUID v1 key', { clientMessageId: '6ba7b810-9dad-11d1-80b4-00c04fd430c8', body: 'x' }],
    ['a free-form key', { clientMessageId: 'msg-1', body: 'x' }],
  ])('refuses %s (400)', async (_case, body) => {
    const res = await sendMessage(app, b, conversationId, body);

    expect(res.status).toBe(400);
    expect(await messageRows()).toHaveLength(0);
  });

  it('refuses a send once the conversation reached MAX_SEQ (409) without storing anything', async () => {
    await prisma.conversation.update({ where: { id: conversationId }, data: { lastMessageSeq: MAX_SEQ } });

    const res = await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: 'x' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect(await messageRows()).toHaveLength(0);
    expect(await lastMessageSeq()).toBe(MAX_SEQ);
  });

  it('stores the message with seq MAX_SEQ when one number is left', async () => {
    await prisma.conversation.update({ where: { id: conversationId }, data: { lastMessageSeq: MAX_SEQ - 1 } });

    const res = await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: 'x' });

    expect(res.status).toBe(201);
    expect(res.body.seq).toBe(MAX_SEQ);
  });

  it('refuses the 31st send of a user within a minute (429) with an integer Retry-After', async () => {
    for (let i = 0; i < 30; i += 1) {
      const res = await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: `m${String(i)}` });
      expect(res.status).toBe(201);
    }

    const res = await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: 'de trop' });

    expect(res.status).toBe(429);
    expect(neutralError(res)).toEqual({ code: 'RATE_LIMITED', message: ERROR_CATALOGUE.RATE_LIMITED.message });
    expect(res.headers['retry-after']).toMatch(/^[1-9]\d*$/);
    expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(60);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(await messageRows()).toHaveLength(30);
  });

  it('counts replays in the user quota', async () => {
    const body = { clientMessageId: randomUUID(), body: 'rejoué' };
    for (let i = 0; i < 30; i += 1) await sendMessage(app, b, conversationId, body);

    const res = await sendMessage(app, b, conversationId, body);

    expect(res.status).toBe(429);
    expect(await messageRows()).toHaveLength(1);
  });

  it('applies the per-conversation budget: A 30 + B 10, then B is refused (429)', async () => {
    for (let i = 0; i < 30; i += 1) {
      expect((await sendMessage(app, a, conversationId, { clientMessageId: randomUUID(), body: `a${String(i)}` })).status).toBe(201);
    }
    for (let i = 0; i < 10; i += 1) {
      expect((await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: `b${String(i)}` })).status).toBe(201);
    }

    const res = await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: 'b de trop' });

    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
    expect(res.headers['retry-after']).toMatch(/^[1-9]\d*$/);
    expect(await messageRows()).toHaveLength(40);
  });

  it('requires a session (401)', async () => {
    const res = await sendMessage(app, { ...b, auth: { Authorization: 'Bearer invalid' } }, conversationId, {
      clientMessageId: randomUUID(),
      body: 'x',
    });

    expect(res.status).toBe(401);
    expect(await messageRows()).toHaveLength(0);
  });
});
