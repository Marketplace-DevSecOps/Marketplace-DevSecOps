import { randomUUID } from 'node:crypto';
import type { Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Category } from '../../src/generated/prisma/client.js';
import { MESSAGE_DTO_KEYS, mobileMessageSchema, openConversationId, publishProduct, sendMessage } from '../helpers/messaging.js';
import { signIn, type Member } from '../helpers/products.js';
import {
  ack,
  connectSocket,
  expectNoEvent,
  recordEvents,
  startTestServer,
  waitForDisconnect,
  waitForEvent,
  type TestServer,
} from '../helpers/realtime.js';
import { createCategory, createTestPrisma, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
/** Fresh server per test: each one owns its quota store. */
let server: TestServer;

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

/** Connects `member` and joins the conversation. */
async function joined(member: Member, id: string = conversationId): Promise<Socket> {
  const socket = await connectSocket(server.url, member.accessToken);
  const res = await ack(socket, 'conversation:join', { conversationId: id });
  if (!res.ok) throw new Error(`join failed with ${res.error.code}`);
  return socket;
}

function socketSend(socket: Socket, body: string, clientMessageId: string = randomUUID(), id: string = conversationId) {
  return ack(socket, 'message:send', { conversationId: id, clientMessageId, body });
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  server = await startTestServer({ prisma });
  [a, b] = [await signIn(server.app, 'Vendeur A'), await signIn(server.app, 'Acheteur B')];
  category = await createCategory(prisma);
  conversationId = await openConversationId(server.app, b, await publishProduct(server.app, a, category.id));
});

afterEach(async () => {
  await server.close();
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('Socket.IO over the live server: join and send', { timeout: 20_000 }, () => {
  it('serves REST and Socket.IO on the same port and joins with the current lastMessageSeq', async () => {
    const socket = await connectSocket(server.url, b.accessToken);
    expect(await ack(socket, 'conversation:join', { conversationId })).toEqual({
      ok: true,
      data: { conversationId, lastMessageSeq: 0 },
    });

    expect((await sendMessage(server.app, b, conversationId, { clientMessageId: randomUUID(), body: 'REST' })).status).toBe(201);
    expect(await ack(socket, 'conversation:join', { conversationId: conversationId.toUpperCase() })).toEqual({
      ok: true,
      data: { conversationId, lastMessageSeq: 1 },
    });
  });

  it('acks a socket send with the committed MessageDto and broadcasts it to the other participant', async () => {
    const [socketA, socketB] = [await joined(a), await joined(b)];
    const created = waitForEvent(socketB, 'message:created');
    const key = randomUUID();

    const res = await socketSend(socketA, '  Bonjour B,\r\ntoujours dispo ?  ', key);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const message = res.data as Record<string, unknown>;
    expect(Object.keys(message).sort()).toEqual(MESSAGE_DTO_KEYS);
    expect(mobileMessageSchema.safeParse(message).success).toBe(true);
    expect(message).toMatchObject({
      conversationId,
      senderId: a.user.id,
      clientMessageId: key,
      body: 'Bonjour B,\ntoujours dispo ?',
      seq: 1,
    });
    expect(await created).toEqual(message);
    const rows = await messageRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: message.id, senderId: a.user.id, seq: 1 });
  });

  it('broadcasts a REST send to the joined sockets once (REST publish path)', async () => {
    const socketA = await joined(a);
    const seen = recordEvents(socketA, 'message:created');
    const first = waitForEvent(socketA, 'message:created');

    const res = await sendMessage(server.app, b, conversationId, { clientMessageId: randomUUID(), body: 'Envoyé en REST' });

    expect(res.status).toBe(201);
    expect(await first).toEqual(res.body);
    await expectNoEvent(socketA, 'message:created');
    expect(seen).toHaveLength(1);
  });

  it('does not rebroadcast a REST replay', async () => {
    const socketA = await joined(a);
    const seen = recordEvents(socketA, 'message:created');
    const body = { clientMessageId: randomUUID(), body: 'Une seule fois' };
    const first = waitForEvent(socketA, 'message:created');

    expect((await sendMessage(server.app, b, conversationId, body)).status).toBe(201);
    await first;
    expect((await sendMessage(server.app, b, conversationId, body)).status).toBe(200);

    await expectNoEvent(socketA, 'message:created');
    expect(seen).toHaveLength(1);
  });

  it('acks a socket replay with the same message and does not broadcast it again', async () => {
    const [socketA, socketB] = [await joined(a), await joined(b)];
    const seen = recordEvents(socketB, 'message:created');
    const key = randomUUID();
    const first = waitForEvent(socketB, 'message:created');

    const original = await socketSend(socketA, 'Je confirme.', key);
    await first;
    const replay = await socketSend(socketA, 'Je confirme.', key);

    expect(original.ok && replay.ok).toBe(true);
    if (!original.ok || !replay.ok) return;
    expect(replay.data).toEqual(original.data);
    await expectNoEvent(socketB, 'message:created');
    expect(seen).toHaveLength(1);
    expect(await messageRows()).toHaveLength(1);
  });

  it.each([
    ['REST then socket', 'rest-first'],
    ['socket then REST', 'socket-first'],
  ] as const)('shares the idempotency key across transports (%s): one row, same message, one broadcast', async (_case, order) => {
    const [socketA, socketB] = [await joined(a), await joined(b)];
    const seen = recordEvents(socketB, 'message:created');
    const first = waitForEvent(socketB, 'message:created');
    const payload = { clientMessageId: randomUUID(), body: 'Même message, deux transports' };
    const viaRest = async () => {
      const res = await sendMessage(server.app, a, conversationId, payload);
      return { status: res.status, message: res.body as Record<string, unknown> };
    };
    const viaSocket = async () => {
      const res = await socketSend(socketA, payload.body, payload.clientMessageId);
      if (!res.ok) throw new Error(`socket send failed with ${res.error.code}`);
      return res.data as Record<string, unknown>;
    };

    let original: Record<string, unknown>;
    let replay: Record<string, unknown>;
    if (order === 'rest-first') {
      const rest = await viaRest();
      expect(rest.status).toBe(201);
      original = rest.message;
      await first;
      replay = await viaSocket();
    } else {
      original = await viaSocket();
      await first;
      const rest = await viaRest();
      expect(rest.status).toBe(200);
      replay = rest.message;
    }

    expect(replay).toEqual(original);
    expect(original).toMatchObject({ clientMessageId: payload.clientMessageId, seq: 1 });
    await expectNoEvent(socketB, 'message:created');
    expect(seen).toEqual([original]);
    const rows = await messageRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: original.id, seq: 1 });
    const conversation = await prisma.conversation.findUniqueOrThrow({ where: { id: conversationId } });
    expect(conversation.lastMessageSeq).toBe(1);
  });

  it('allocates contiguous seqs to concurrent socket and REST sends of both participants', async () => {
    const [socketA, socketB] = [await joined(a), await joined(b)];
    const seenB = recordEvents<{ seq: number }>(socketB, 'message:created');

    const results = await Promise.all([
      ...Array.from({ length: 5 }, (_, i) => socketSend(socketA, `socket A ${String(i)}`)),
      ...Array.from({ length: 5 }, (_, i) => socketSend(socketB, `socket B ${String(i)}`)),
      ...Array.from({ length: 5 }, (_, i) =>
        sendMessage(server.app, a, conversationId, { clientMessageId: randomUUID(), body: `REST A ${String(i)}` }),
      ),
      ...Array.from({ length: 5 }, (_, i) =>
        sendMessage(server.app, b, conversationId, { clientMessageId: randomUUID(), body: `REST B ${String(i)}` }),
      ),
    ]);

    for (const result of results) {
      if ('status' in result) expect(result.status).toBe(201);
      else expect(result.ok).toBe(true);
    }
    expect((await messageRows()).map((row) => row.seq)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    const conversation = await prisma.conversation.findUniqueOrThrow({ where: { id: conversationId } });
    expect(conversation.lastMessageSeq).toBe(20);
    // Every creation reaches B once, whichever transport committed it.
    await expect.poll(() => seenB.length, { timeout: 3000 }).toBe(20);
    expect(new Set(seenB.map((message) => message.seq)).size).toBe(20);
  });

  it('refuses a body of 2001 code points with VALIDATION_ERROR and stores nothing', async () => {
    const socketA = await joined(a);

    expect(await socketSend(socketA, 'é'.repeat(2001))).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    expect(await socketSend(socketA, '😀'.repeat(2001))).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    expect(await messageRows()).toHaveLength(0);
  });

  it('refuses a body with a lone surrogate with VALIDATION_ERROR, stores and broadcasts nothing', async () => {
    const [socketA, socketB] = [await joined(a), await joined(b)];
    const seen = recordEvents(socketB, 'message:created');

    expect(await socketSend(socketA, 'a\ud800b')).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });

    await expectNoEvent(socketB, 'message:created');
    expect(seen).toHaveLength(0);
    expect(await messageRows()).toHaveLength(0);
  });

  it('refuses an envelope above 8192 bytes (PAYLOAD_TOO_LARGE or disconnect) and stores nothing', async () => {
    const socketA = await joined(a);
    // At most 2000 code points, but each control character serializes as \u0001 (6 bytes).
    const body = 'a' + '\u0001'.repeat(1998) + 'a';

    const outcome = await Promise.race([
      socketSend(socketA, body).then(
        (res) => (res.ok ? 'accepted' : res.error.code),
        () => (socketA.connected ? 'no ack' : 'disconnected'),
      ),
      waitForDisconnect(socketA, 5000).then(
        () => 'disconnected',
        () => 'still connected',
      ),
    ]);

    expect(['PAYLOAD_TOO_LARGE', 'disconnected']).toContain(outcome);
    expect(await messageRows()).toHaveLength(0);
  });

  it('closes the connection on a frame above the 8192-byte transport limit, without storing', async () => {
    const socketA = await joined(a);
    const disconnected = waitForDisconnect(socketA);

    socketA.emit('message:send', { conversationId, clientMessageId: randomUUID(), body: 'x'.repeat(9000) }, () => undefined);

    await disconnected;
    expect(await messageRows()).toHaveLength(0);
  });
});

describe('Socket.IO send quota, shared with REST', { timeout: 20_000 }, () => {
  it('refuses the 31st socket send of a user with RATE_LIMITED and retryAfterSeconds, then REST too', async () => {
    const socketA = await joined(a);
    for (let i = 0; i < 30; i += 1) {
      const res = await socketSend(socketA, `message ${String(i)}`);
      expect(res.ok).toBe(true);
    }

    const refused = await socketSend(socketA, 'trente et unième');

    expect(refused).toMatchObject({ ok: false, error: { code: 'RATE_LIMITED' } });
    if (refused.ok) return;
    expect(Number.isInteger(refused.retryAfterSeconds)).toBe(true);
    expect(refused.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(refused.retryAfterSeconds).toBeLessThanOrEqual(60);
    const rest = await sendMessage(server.app, a, conversationId, { clientMessageId: randomUUID(), body: 'REST' });
    expect(rest.status).toBe(429);
    expect(await messageRows()).toHaveLength(30);
  });

  it('counts REST and socket sends in one per-user budget (15 REST + 15 socket, 31st refused)', async () => {
    const socketA = await joined(a);
    for (let i = 0; i < 15; i += 1) {
      const res = await sendMessage(server.app, a, conversationId, { clientMessageId: randomUUID(), body: `REST ${String(i)}` });
      expect(res.status).toBe(201);
      expect((await socketSend(socketA, `socket ${String(i)}`)).ok).toBe(true);
    }

    expect(await socketSend(socketA, 'de trop')).toMatchObject({ ok: false, error: { code: 'RATE_LIMITED' } });
    expect(await messageRows()).toHaveLength(30);
  });

  it('applies the per-conversation budget to socket sends', async () => {
    await server.close();
    server = await startTestServer({ prisma, quota: { perConversation: 2 } });
    const [socketA, socketB] = [await joined(a), await joined(b)];

    expect((await socketSend(socketA, 'un')).ok).toBe(true);
    expect((await socketSend(socketA, 'deux')).ok).toBe(true);

    expect(await socketSend(socketB, 'trois')).toMatchObject({ ok: false, error: { code: 'RATE_LIMITED' } });
    expect(await messageRows()).toHaveLength(2);
  });
});
