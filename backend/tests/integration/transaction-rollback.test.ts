// Resilience: a failure inside the message-send and conversation-open
// transactions rolls everything back. Real PostgreSQL triggers (created here,
// dropped in afterAll) raise an exception mid-transaction: no partial row is
// left, Conversation.lastMessageSeq does not move and the next send gets the
// next seq without a gap.
import { randomUUID } from 'node:crypto';
import type request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Category } from '../../src/generated/prisma/client.js';
import { openConversation, openConversationId, publishProduct, sendMessage } from '../helpers/messaging.js';
import { signIn, type Member } from '../helpers/products.js';
import { ack, connectSocket, expectNoEvent, startTestServer, type TestServer } from '../helpers/realtime.js';
import { createCategory, createTestPrisma, truncateAll } from '../helpers/testDb.js';

const FAIL = '__FAIL_TX__';

const prisma = createTestPrisma();
let server: TestServer;
/** Seller. */
let a: Member;
/** Buyer. */
let b: Member;
let category: Category;

async function createTriggers(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION test_fail_tx() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION 'injected test failure';
    END $$`);
  // Message insert: the conversation counter was already incremented in the same transaction.
  await prisma.$executeRawUnsafe(`
    CREATE TRIGGER test_fail_message BEFORE INSERT ON "Message"
    FOR EACH ROW WHEN (strpos(NEW.body, '${FAIL}') > 0) EXECUTE FUNCTION test_fail_tx()`);
  // Participant insert: the Conversation row was already inserted in the same transaction.
  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION test_fail_participant() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM "Conversation" c JOIN "Product" p ON p.id = c."productId"
        WHERE c.id = NEW."conversationId" AND strpos(p.title, '${FAIL}') > 0
      ) THEN
        RAISE EXCEPTION 'injected test failure';
      END IF;
      RETURN NEW;
    END $$`);
  await prisma.$executeRawUnsafe(`
    CREATE TRIGGER test_fail_participant BEFORE INSERT ON "ConversationParticipant"
    FOR EACH ROW EXECUTE FUNCTION test_fail_participant()`);
}

async function dropTriggers(): Promise<void> {
  await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS test_fail_message ON "Message"');
  await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS test_fail_participant ON "ConversationParticipant"');
  await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS test_fail_tx()');
  await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS test_fail_participant()');
}

function expectNeutral500(res: request.Response): void {
  expect(res.status).toBe(500);
  expect(res.body.error.code).toBe('INTERNAL_ERROR');
  expect(Object.keys(res.body.error as object).sort()).toEqual(['code', 'correlationId', 'message']);
  expect(res.text).not.toContain('injected');
  expect(res.text).not.toContain(FAIL);
}

beforeAll(async () => {
  await prisma.$connect();
  await dropTriggers();
  await createTriggers();
});

beforeEach(async () => {
  await truncateAll(prisma);
  server = await startTestServer({ prisma });
  [a, b] = [await signIn(server.app, 'Vendeur A'), await signIn(server.app, 'Acheteur B')];
  category = await createCategory(prisma);
});

afterEach(async () => {
  await server.close();
});

afterAll(async () => {
  await dropTriggers();
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('message send transaction', { timeout: 20_000 }, () => {
  let conversationId: string;

  beforeEach(async () => {
    conversationId = await openConversationId(server.app, b, await publishProduct(server.app, a, category.id));
    const first = await sendMessage(server.app, b, conversationId, { clientMessageId: randomUUID(), body: 'Bonjour' });
    expect(first.status).toBe(201);
  });

  async function state() {
    const conversation = await prisma.conversation.findUniqueOrThrow({ where: { id: conversationId } });
    const messages = await prisma.message.findMany({ where: { conversationId }, orderBy: { seq: 'asc' } });
    return { lastMessageSeq: conversation.lastMessageSeq, seqs: messages.map((m) => m.seq), bodies: messages.map((m) => m.body) };
  }

  it('REST: a failing insert leaves the counter and the messages unchanged, the next send gets seq + 1', async () => {
    const before = await state();
    expect(before).toEqual({ lastMessageSeq: 1, seqs: [1], bodies: ['Bonjour'] });

    const failed = await sendMessage(server.app, b, conversationId, { clientMessageId: randomUUID(), body: `x ${FAIL}` });
    expectNeutral500(failed);
    expect(await state()).toEqual(before);

    const next = await sendMessage(server.app, b, conversationId, { clientMessageId: randomUUID(), body: 'Suite' });
    expect(next.status).toBe(201);
    expect(next.body.seq).toBe(2);
    expect(await state()).toEqual({ lastMessageSeq: 2, seqs: [1, 2], bodies: ['Bonjour', 'Suite'] });
  });

  it('Socket.IO: a failing insert acks ok:false, broadcasts nothing and leaves no gap', async () => {
    const [socketA, socketB] = [await connectSocket(server.url, a.accessToken), await connectSocket(server.url, b.accessToken)];
    for (const socket of [socketA, socketB]) {
      expect((await ack(socket, 'conversation:join', { conversationId })).ok).toBe(true);
    }
    const before = await state();

    const noBroadcast = expectNoEvent(socketA, 'message:created', 500);
    const failed = await ack(socketB, 'message:send', { conversationId, clientMessageId: randomUUID(), body: `x ${FAIL}` });
    expect(failed.ok).toBe(false);
    expect(JSON.stringify(failed)).not.toContain('injected');
    await noBroadcast;
    expect(await state()).toEqual(before);

    const next = await ack(socketB, 'message:send', { conversationId, clientMessageId: randomUUID(), body: 'Suite' });
    expect(next.ok).toBe(true);
    expect(await state()).toEqual({ lastMessageSeq: 2, seqs: [1, 2], bodies: ['Bonjour', 'Suite'] });
  });
});

describe('conversation open transaction', { timeout: 20_000 }, () => {
  it('a failing participant insert leaves no conversation and no participant; a retry without the failure gives 201', async () => {
    const productId = await publishProduct(server.app, a, category.id, { title: `Vélo ${FAIL}` });

    const failed = await openConversation(server.app, b, productId);
    expectNeutral500(failed);
    expect(await prisma.conversation.count()).toBe(0);
    expect(await prisma.conversationParticipant.count()).toBe(0);

    await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS test_fail_participant ON "ConversationParticipant"');
    try {
      const retry = await openConversation(server.app, b, productId);
      expect(retry.status).toBe(201);
      expect(await prisma.conversation.count()).toBe(1);
      expect(await prisma.conversationParticipant.count()).toBe(2);
    } finally {
      await prisma.$executeRawUnsafe(`
        CREATE TRIGGER test_fail_participant BEFORE INSERT ON "ConversationParticipant"
        FOR EACH ROW EXECUTE FUNCTION test_fail_participant()`);
    }
  });
});
