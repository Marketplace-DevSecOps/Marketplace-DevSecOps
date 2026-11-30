import { randomUUID } from 'node:crypto';
import type request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CONVERSATION_DTO_KEYS,
  listConversations,
  listMessages,
  MESSAGE_DTO_KEYS,
  mobileConversationSchema,
  openConversation,
  publishProduct,
  sendMessage,
} from '../helpers/messaging.js';
import { neutralError, signIn, UNKNOWN_ID, type Member } from '../helpers/products.js';
import { buildTestApp } from '../helpers/testApp.js';
import { createCategory, createTestPrisma, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
const { app } = buildTestApp({ prisma });
/** Unique marker placed in the last message: only the two participants may read it. */
const BODY_MARKER = `last-marker-${randomUUID()}`;

/** Seller of the listing. */
let a: Member;
/** Buyer. */
let b: Member;
/** Third party. */
let c: Member;
/** Third party with the ADMIN role. */
let admin: Member;
let productId: string;

/** Everything a client can read from a response. */
function exposed(res: request.Response): string {
  return JSON.stringify({ body: res.body as unknown, headers: res.headers });
}

/** Account and session data that no messaging response may contain. */
async function accountSecrets(member: Member): Promise<string[]> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: member.user.id } });
  const session = await prisma.session.findFirstOrThrow({ where: { userId: user.id } });
  return [user.email, user.passwordHash, member.user.password, member.accessToken, session.id, session.refreshTokenHash];
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  a = await signIn(app, 'Vendeur A');
  b = await signIn(app, 'Acheteur B');
  c = await signIn(app, 'Tiers C');
  admin = await signIn(app, 'Admin D');
  await prisma.user.update({ where: { id: admin.user.id }, data: { role: 'ADMIN' } });
  // An ADMIN seller: the role must not leak through the conversation either.
  await prisma.user.update({ where: { id: a.user.id }, data: { role: 'ADMIN' } });
  productId = await publishProduct(app, a, (await createCategory(prisma)).id);
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('conversation exposure (API-09 to API-11)', () => {
  it('shows lastMessage to the two participants only', async () => {
    const opened = await openConversation(app, b, productId);
    expect(opened.status).toBe(201);
    const conversationId = opened.body.id as string;
    expect(opened.body.lastMessage).toBeNull();
    const sent = await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: BODY_MARKER });
    expect(sent.status).toBe(201);

    for (const participant of [a, b]) {
      const list = await listConversations(app, participant);
      expect(list.status).toBe(200);
      expect(list.body.items).toHaveLength(1);
      const [item] = list.body.items as Record<string, unknown>[];
      expect(mobileConversationSchema.safeParse(item).success).toBe(true);
      expect(item).toMatchObject({ id: conversationId, lastMessageSeq: 1, lastMessage: sent.body as Record<string, unknown> });
    }
    const reopened = await openConversation(app, b, productId);
    expect(reopened.status).toBe(200);
    expect(reopened.body.lastMessage).toEqual(sent.body);

    for (const outsider of [c, admin]) {
      const list = await listConversations(app, outsider);
      expect(list.status).toBe(200);
      expect(list.body).toEqual({ items: [], nextCursor: null });

      const history = await listMessages(app, outsider, conversationId);
      const unknownHistory = await listMessages(app, outsider, UNKNOWN_ID);
      const send = await sendMessage(app, outsider, conversationId, { clientMessageId: randomUUID(), body: 'Bonjour' });
      const unknownSend = await sendMessage(app, outsider, UNKNOWN_ID, { clientMessageId: randomUUID(), body: 'Bonjour' });
      expect([history.status, unknownHistory.status, send.status, unknownSend.status]).toEqual([404, 404, 404, 404]);
      expect(neutralError(history)).toEqual(neutralError(unknownHistory));
      expect(neutralError(send)).toEqual(neutralError(unknownSend));
      for (const res of [list, history, send]) {
        expect(exposed(res)).not.toContain(BODY_MARKER);
        expect(exposed(res)).not.toContain(conversationId);
      }
    }
    // The outsiders' attempts stored nothing.
    expect(await prisma.message.count()).toBe(1);
  });

  it('carries exactly the documented fields, without email, role, status, hash or raw participant ids', async () => {
    const opened = await openConversation(app, b, productId);
    const conversationId = opened.body.id as string;
    const sent = await sendMessage(app, b, conversationId, { clientMessageId: randomUUID(), body: 'Toujours disponible ?' });
    const replay = await sendMessage(app, b, conversationId, { clientMessageId: sent.body.clientMessageId as string, body: 'Toujours disponible ?' });
    const reopened = await openConversation(app, b, productId);
    const listA = await listConversations(app, a);
    const listB = await listConversations(app, b);
    const history = await listMessages(app, a, conversationId);
    expect([opened.status, sent.status, replay.status, reopened.status, listA.status, listB.status, history.status]).toEqual([
      201, 201, 200, 200, 200, 200, 200,
    ]);

    const conversations = [
      opened.body,
      reopened.body,
      ...(listA.body.items as unknown[]),
      ...(listB.body.items as unknown[]),
    ] as Record<string, unknown>[];
    const messages = [sent.body, replay.body, ...(history.body.items as unknown[])] as Record<string, unknown>[];
    for (const dto of conversations) {
      expect(Object.keys(dto).sort()).toEqual(CONVERSATION_DTO_KEYS);
      expect(dto.buyer).toEqual({ id: b.user.id, displayName: 'Acheteur B' });
      expect(dto.seller).toEqual({ id: a.user.id, displayName: 'Vendeur A' });
    }
    for (const dto of [...messages, ...conversations.flatMap((item) => (item.lastMessage ? [item.lastMessage] : []))]) {
      expect(Object.keys(dto as Record<string, unknown>).sort()).toEqual(MESSAGE_DTO_KEYS);
    }

    const secrets = [...(await accountSecrets(a)), ...(await accountSecrets(b))];
    for (const res of [opened, sent, replay, reopened, listA, listB, history]) {
      const text = exposed(res);
      expect(text).not.toMatch(/"email"|"role"|"status"|"passwordHash"|"sellerId"|"buyerId"|"participants"|"lastReadSeq"|ADMIN|argon2/);
      for (const secret of secrets) expect(text).not.toContain(secret);
    }
  });
});
