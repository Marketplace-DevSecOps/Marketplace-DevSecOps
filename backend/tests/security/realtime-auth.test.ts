import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ERROR_CATALOGUE } from '../../src/contracts/errors.js';
import { REFRESH_REUSE_GRACE_MS } from '../../src/modules/auth/sessions.service.js';
import { createAccessTokenService, hashRefreshToken } from '../../src/modules/auth/tokens.js';
import { mobileLogin } from '../helpers/auth.js';
import { openConversationId, publishProduct, sendMessage } from '../helpers/messaging.js';
import { signIn, UNKNOWN_ID, type Member } from '../helpers/products.js';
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
import { ALLOWED_ORIGIN } from '../helpers/testApp.js';
import { createCategory, createTestPrisma, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
/** Fresh server per test: each one owns its quota store. */
let server: TestServer;

/** Seller of the listing. */
let a: Member;
/** Buyer. */
let b: Member;
/** Third party, not in the conversation. */
let c: Member;
/** Conversation of B about A's listing. */
let conversationId: string;

const ERROR_KEYS = ['code', 'correlationId', 'message'];

/** The connect_error of a refused handshake. */
async function refusedHandshake(accessToken: string | undefined, options: Parameters<typeof connectSocket>[2] = {}) {
  try {
    await connectSocket(server.url, accessToken, options);
  } catch (err) {
    return err as Error & { data?: { error?: Record<string, unknown> } };
  }
  throw new Error('the handshake was accepted');
}

function expectUnauthorized(err: { data?: { error?: Record<string, unknown> } }) {
  const error = err.data?.error;
  expect(error).toBeDefined();
  expect(Object.keys(error ?? {}).sort()).toEqual(ERROR_KEYS);
  expect(error).toMatchObject({ code: 'UNAUTHORIZED', message: ERROR_CATALOGUE.UNAUTHORIZED.message });
  expect(error?.correlationId).toEqual(expect.any(String));
}

/** Connects `member` and joins the conversation. */
async function joined(member: Member): Promise<Socket> {
  const socket = await connectSocket(server.url, member.accessToken);
  const res = await ack(socket, 'conversation:join', { conversationId });
  if (!res.ok) throw new Error(`join failed with ${res.error.code}`);
  return socket;
}

/** The ack error without its per-request correlation id. */
function neutralAck(res: Awaited<ReturnType<typeof ack>>): unknown {
  if (res.ok) return res;
  const error: Record<string, unknown> = { ...res.error };
  delete error.correlationId;
  return { ...res, error };
}

function messageRows() {
  return prisma.message.findMany();
}

function mobilePost(path: '/auth/mobile/refresh' | '/auth/mobile/logout', body: object) {
  return request(server.app).post(`/api/v1${path}`).send(body);
}

/** sub and sid of an access token (payload decoded, signature not checked). */
function claimsOf(token: string): { userId: string; sessionId: string } {
  const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')) as { sub: string; sid: string };
  return { userId: payload.sub, sessionId: payload.sid };
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  server = await startTestServer({ prisma });
  [a, b, c] = [await signIn(server.app, 'Vendeur A'), await signIn(server.app, 'Acheteur B'), await signIn(server.app, 'Tiers C')];
  const category = await createCategory(prisma);
  conversationId = await openConversationId(server.app, b, await publishProduct(server.app, a, category.id));
});

afterEach(async () => {
  await server.close();
});

afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('Socket.IO handshake', { timeout: 20_000 }, () => {
  it('accepts a valid token, from a native client (no Origin) or an allowed Web origin', async () => {
    expect((await connectSocket(server.url, b.accessToken)).connected).toBe(true);
    expect((await connectSocket(server.url, b.accessToken, { extraHeaders: { Origin: ALLOWED_ORIGIN } })).connected).toBe(true);
  });

  it('refuses a missing token with an UNAUTHORIZED ErrorBody', async () => {
    expectUnauthorized(await refusedHandshake(undefined));
  });

  it('refuses a tampered token (one signature character changed)', async () => {
    const [header, payload, signature = ''] = b.accessToken.split('.');
    const tampered = `${header ?? ''}.${payload ?? ''}.${signature.startsWith('A') ? 'B' : 'A'}${signature.slice(1)}`;
    expectUnauthorized(await refusedHandshake(tampered));
  });

  it('refuses an expired token of a live session', async () => {
    const tenMinutesAgo = createAccessTokenService(server.config, () => new Date(Date.now() - 11 * 60_000));
    const { token } = await tenMinutesAgo.sign(claimsOf(b.accessToken));
    expectUnauthorized(await refusedHandshake(token));
  });

  it('refuses the access token of a logged-out session', async () => {
    const { accessToken, refreshToken } = await mobileLogin(server.app, b.user.email);
    expect((await mobilePost('/auth/mobile/logout', { refreshToken })).status).toBe(204);
    expectUnauthorized(await refusedHandshake(accessToken));
  });

  it('refuses the token of a disabled account', async () => {
    await prisma.user.update({ where: { id: b.user.id }, data: { status: 'DISABLED' } });
    expectUnauthorized(await refusedHandshake(b.accessToken));
  });

  it('refuses a token in the query string and a forbidden Origin', async () => {
    await expect(connectSocket(server.url, undefined, { query: { accessToken: b.accessToken } })).rejects.toBeDefined();
    await expect(
      connectSocket(server.url, b.accessToken, { extraHeaders: { Origin: 'https://evil.example.test' } }),
    ).rejects.toBeDefined();
  });
});

describe('Socket.IO room authorization', { timeout: 20_000 }, () => {
  it('answers a third party join and send with NOT_FOUND, identical to an unknown id, and stores nothing', async () => {
    const [socketA, socketB] = [await joined(a), await joined(b)];
    const socketC = await connectSocket(server.url, c.accessToken);
    const seenA = recordEvents(socketA, 'message:created');
    const seenB = recordEvents(socketB, 'message:created');
    const send = (id: string) => ack(socketC, 'message:send', { conversationId: id, clientMessageId: randomUUID(), body: 'Intrus' });

    const join = await ack(socketC, 'conversation:join', { conversationId });
    const unknownJoin = await ack(socketC, 'conversation:join', { conversationId: UNKNOWN_ID });
    const sent = await send(conversationId);
    const unknownSent = await send(UNKNOWN_ID);

    expect(join).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(neutralAck(join)).toEqual(neutralAck(unknownJoin));
    expect(sent).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(neutralAck(sent)).toEqual(neutralAck(unknownSent));
    expect(await messageRows()).toHaveLength(0);
    await expectNoEvent(socketB, 'message:created');
    expect(seenA).toHaveLength(0);
    expect(seenB).toHaveLength(0);
  });

  it('never delivers the conversation messages to a third party', async () => {
    const socketA = await joined(a);
    const socketC = await connectSocket(server.url, c.accessToken);
    await ack(socketC, 'conversation:join', { conversationId });
    const seenC = recordEvents(socketC, 'message:created');
    const delivered = waitForEvent(socketA, 'message:created');

    expect((await sendMessage(server.app, b, conversationId, { clientMessageId: randomUUID(), body: 'Privé' })).status).toBe(201);
    await delivered;

    await expectNoEvent(socketC, 'message:created');
    expect(seenC).toHaveLength(0);
  });

  it('refuses a senderId in the send payload with VALIDATION_ERROR and stores nothing', async () => {
    const socketB = await joined(b);

    const res = await ack(socketB, 'message:send', {
      conversationId,
      clientMessageId: randomUUID(),
      body: 'Usurpé',
      senderId: a.user.id,
    });

    expect(res).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    expect(await messageRows()).toHaveLength(0);
  });

  it('refuses a client-named room field on join with VALIDATION_ERROR', async () => {
    const socketB = await connectSocket(server.url, b.accessToken);

    expect(await ack(socketB, 'conversation:join', { conversationId, room: 'conversation:other' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_ERROR' },
    });
  });
});

describe('Socket.IO revocation', { timeout: 20_000 }, () => {
  it('disconnects a joined socket on mobile logout; the token is then refused everywhere', async () => {
    const { accessToken, refreshToken } = await mobileLogin(server.app, b.user.email);
    const socketA = await joined(a);
    const socketB = await connectSocket(server.url, accessToken);
    expect((await ack(socketB, 'conversation:join', { conversationId })).ok).toBe(true);
    const seenB = recordEvents(socketB, 'message:created');
    const disconnected = waitForDisconnect(socketB, 3000);

    expect((await mobilePost('/auth/mobile/logout', { refreshToken })).status).toBe(204);

    await disconnected;
    expect(socketB.connected).toBe(false);
    expectUnauthorized(await refusedHandshake(accessToken));
    const rest = await request(server.app).get('/api/v1/conversations').set('Authorization', `Bearer ${accessToken}`);
    expect(rest.status).toBe(401);
    const delivered = waitForEvent(socketA, 'message:created');
    expect((await ack(socketA, 'message:send', { conversationId, clientMessageId: randomUUID(), body: 'Après' })).ok).toBe(true);
    await delivered;
    await expectNoEvent(socketB, 'message:created');
    expect(seenB).toHaveLength(0);
  });

  it('disconnects the socket when a refresh token reuse revokes the family', async () => {
    const { accessToken, refreshToken } = await mobileLogin(server.app, b.user.email);
    const socketB = await connectSocket(server.url, accessToken);
    expect((await mobilePost('/auth/mobile/refresh', { refreshToken })).status).toBe(200);
    // The rotated token stays valid for its own session until the reuse is detected.
    expect(socketB.connected).toBe(true);
    await prisma.session.update({
      where: { refreshTokenHash: hashRefreshToken(refreshToken) },
      data: { usedAt: new Date(Date.now() - REFRESH_REUSE_GRACE_MS - 1000) },
    });
    const disconnected = waitForDisconnect(socketB, 3000);

    expect((await mobilePost('/auth/mobile/refresh', { refreshToken })).status).toBe(401);

    await disconnected;
    expectUnauthorized(await refusedHandshake(accessToken));
  });

  it('disconnects the socket of an account disabled in the database (periodic check)', async () => {
    const socketB = await joined(b);
    const disconnected = waitForDisconnect(socketB, 3500);

    await prisma.user.update({ where: { id: b.user.id }, data: { status: 'DISABLED' } });

    await disconnected;
    expect(socketB.connected).toBe(false);
  });
});
