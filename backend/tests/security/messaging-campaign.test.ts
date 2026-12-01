// Real HTTP + Socket.IO + PostgreSQL campaign. No vi.mock, service doubles or reduced quotas.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createAccessTokenService, ACCESS_TOKEN_TTL_SECONDS } from '../../src/modules/auth/tokens.js';
import { MESSAGES_PER_USER_PER_MINUTE, MESSAGES_PER_CONVERSATION_PER_MINUTE } from '../../src/modules/messages/messages.quota.js';
import { mobileLogin } from '../helpers/auth.js';
import { listConversations, listMessages, messagesPath, openConversationId, publishProduct, sendMessage } from '../helpers/messaging.js';
import { signIn, UNKNOWN_ID, type Member } from '../helpers/products.js';
import { ack, connectSocket, expectNoEvent, recordEvents, startTestServer, waitForDisconnect, waitForEvent, type TestServer } from '../helpers/realtime.js';
import { createCategory, createTestPrisma, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
let server: TestServer;
let a: Member; let b: Member; let c: Member; let conversationId: string; let productId: string;
const text = 'Texte strictement fictif de la campagne Anas';
const key = () => randomUUID();
const claimsOf = (token: string) => {
  const claims = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')) as { sub: string; sid: string };
  return { userId: claims.sub, sessionId: claims.sid };
};
async function joined(member: Member, token = member.accessToken) {
  const socket = await connectSocket(server.url, token);
  expect(await ack(socket, 'conversation:join', { conversationId })).toMatchObject({ ok: true, data: { conversationId } });
  return socket;
}
const socketSend = (socket: Socket, body = text, clientMessageId = key()) => ack(socket, 'message:send', { conversationId, clientMessageId, body });
const rowCount = () => prisma.message.count({ where: { conversationId } });
const noPrivateText = (body: unknown) => expect(JSON.stringify(body)).not.toContain(text);

beforeAll(async () => { await prisma.$connect(); });
beforeEach(async () => {
  await truncateAll(prisma); server = await startTestServer({ prisma, captureLogs: true });
  a = await signIn(server.app, 'Fictif A'); b = await signIn(server.app, 'Fictif B'); c = await signIn(server.app, 'Fictif C');
  const category = await createCategory(prisma); productId = await publishProduct(server.app, a, category.id);
  conversationId = await openConversationId(server.app, b, productId);
});
afterEach(async () => { await server.close(); });
afterAll(async () => { await truncateAll(prisma); await prisma.$disconnect(); });

describe('Anas security campaign A/B participants and C outsider', { timeout: 30_000 }, () => {
  it('SEC-MSG-01: lists only owned conversations and authorized last messages', async () => {
    expect((await sendMessage(server.app, b, conversationId, { clientMessageId: key(), body: text })).status).toBe(201);
    for (const member of [a, b]) {
      const list = await listConversations(server.app, member);
      expect(list.status).toBe(200); expect(list.headers['cache-control']).toBe('no-store');
      expect(list.body.items).toHaveLength(1); expect(list.body.items[0]).toMatchObject({ id: conversationId, lastMessage: { body: text } });
    }
    const outsider = await listConversations(server.app, c);
    expect(outsider.status).toBe(200); expect(outsider.body).toEqual({ items: [], nextCursor: null }); noPrivateText(outsider.body);
  });
  it('SEC-MSG-02: denies C history, borrowed cursor and REST send with an unknown-resource-equivalent 404', async () => {
    for (let i = 0; i < 2; i++) await sendMessage(server.app, a, conversationId, { clientMessageId: key(), body: text });
    const page = await listMessages(server.app, b, conversationId, { limit: 1 }); expect(page.status).toBe(200);
    for (const query of [{ afterSeq: 0 }, { cursor: page.body.nextCursor as string }] as Record<string, string | number>[]) {
      const response = await listMessages(server.app, c, conversationId, query); expect(response.status).toBe(404); noPrivateText(response.body);
    }
    const forbidden = await sendMessage(server.app, c, conversationId, { clientMessageId: key(), body: text });
    const absent = await sendMessage(server.app, c, UNKNOWN_ID, { clientMessageId: key(), body: text });
    expect(forbidden.status).toBe(404); expect(absent.status).toBe(404);
    expect(forbidden.body.error.code).toBe(absent.body.error.code); expect(forbidden.body.error.message).toBe(absent.body.error.message);
    noPrivateText(forbidden.body); expect(await rowCount()).toBe(2);
  });
  it('SEC-MSG-03: refuses forged seller, buyer and participants during conversation creation', async () => {
    for (const extra of [{ sellerId: c.user.id }, { buyerId: c.user.id }, { participants: [a.user.id, b.user.id, c.user.id] }]) {
      const response = await request(server.app).post('/api/v1/conversations').set(b.auth).send({ productId, ...extra });
      expect(response.status).toBe(400); expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect(await prisma.conversation.count()).toBe(1); expect(await prisma.conversationParticipant.count()).toBe(2);
  });
  it('SEC-MSG-04: refuses C room entry and socket send, arbitrary rooms and forged sender on both transports', async () => {
    const sa = await joined(a); const sc = await connectSocket(server.url, c.accessToken);
    expect(await ack(sc, 'conversation:join', { conversationId })).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(await socketSend(sc)).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(await ack(sc, 'conversation:join', { conversationId, room: 'conversation:' + conversationId })).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    expect(await ack(sa, 'message:send', { conversationId, clientMessageId: key(), body: text, senderId: c.user.id })).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    const rest = await sendMessage(server.app, b, conversationId, { clientMessageId: key(), body: text, senderId: a.user.id });
    expect(rest.status).toBe(400); expect(await rowCount()).toBe(0);
  });
  it('SEC-MSG-05: REST and socket creations persist canonical data and reach B but never C', async () => {
    const sa = await joined(a); const sb = await joined(b); const sc = await connectSocket(server.url, c.accessToken);
    const cEvents = recordEvents(sc, 'message:created');
    const first = waitForEvent(sb, 'message:created');
    const rest = await sendMessage(server.app, a, conversationId, { clientMessageId: key(), body: text });
    expect(rest.status).toBe(201); expect(await first).toEqual(rest.body);
    const second = waitForEvent(sb, 'message:created'); const sent = await socketSend(sa);
    expect(sent.ok).toBe(true); if (!sent.ok) return; expect(await second).toEqual(sent.data);
    const rows = await prisma.message.findMany({ where: { conversationId }, orderBy: { seq: 'asc' } });
    expect(rows.map(m => m.senderId)).toEqual([a.user.id, a.user.id]); expect(rows.map(m => m.seq)).toEqual([1, 2]);
    expect(rows.map(m => m.id)).toEqual([rest.body.id, (sent.data as { id: string }).id]);
    await expectNoEvent(sc, 'message:created'); expect(cEvents).toHaveLength(0);
  });
  it.each(['REST-first', 'socket-first'] as const)('SEC-MSG-06 %s: identical idempotency key is canonical; changed text conflicts without data leak or rebroadcast', async (order) => {
    const sa = await joined(a); const sb = await joined(b); const seen = recordEvents(sb, 'message:created'); const id = key();
    const received = waitForEvent(sb, 'message:created');
    let original: unknown;
    if (order === 'REST-first') {
      const first = await sendMessage(server.app, a, conversationId, { clientMessageId: id, body: text }); expect(first.status).toBe(201); original = first.body;
    } else { const first = await socketSend(sa, text, id); expect(first.ok).toBe(true); if (!first.ok) return; original = first.data; }
    expect(await received).toEqual(original);
    const replay = await socketSend(sa, text, id); expect(replay).toEqual({ ok: true, data: original });
    const restReplay = await sendMessage(server.app, a, conversationId, { clientMessageId: id, body: text }); expect(restReplay.status).toBe(200); expect(restReplay.body).toEqual(original);
    const changed = await socketSend(sa, 'Autre texte fictif', id); expect(changed).toMatchObject({ ok: false, error: { code: 'CONFLICT' } }); noPrivateText(changed);
    const restChanged = await sendMessage(server.app, a, conversationId, { clientMessageId: id, body: 'Autre texte fictif' }); expect(restChanged.status).toBe(409); noPrivateText(restChanged.body);
    await expectNoEvent(sb, 'message:created'); expect(seen).toHaveLength(1); expect(await rowCount()).toBe(1);
  });
  it('SEC-MSG-07: absent and actually expired signed credentials fail on REST and socket handshake', async () => {
    const expired = await createAccessTokenService(server.config, () => new Date(Date.now() - (ACCESS_TOKEN_TTL_SECONDS + 60) * 1000)).sign(claimsOf(b.accessToken));
    for (const token of [undefined, expired.token]) {
      let get = request(server.app).get(messagesPath(conversationId));
      if (token) get = get.set('Authorization', 'Bearer ' + token);
      expect((await get).status).toBe(401);
      let post = request(server.app).post(messagesPath(conversationId)); if (token) post = post.set('Authorization', 'Bearer ' + token);
      expect((await post.send({ clientMessageId: key(), body: text })).status).toBe(401);
      await expect(connectSocket(server.url, token)).rejects.toMatchObject({ data: { error: { code: 'UNAUTHORIZED' } } });
    }
    expect(await rowCount()).toBe(0);
  });
  it('SEC-MSG-08: logout revokes a previously joined socket and prevents REST and socket broadcasts to it', async () => {
    const session = await mobileLogin(server.app, b.user.email); const sa = await joined(a); const sb = await joined(b, session.accessToken);
    const seen = recordEvents(sb, 'message:created'); const gone = waitForDisconnect(sb);
    expect((await request(server.app).post('/api/v1/auth/mobile/logout').send({ refreshToken: session.refreshToken })).status).toBe(204);
    await gone; expect(sb.connected).toBe(false);
    for (const path of ['/api/v1/conversations', messagesPath(conversationId)]) {
      expect((await request(server.app).get(path).set('Authorization', 'Bearer ' + session.accessToken)).status).toBe(401);
    }
    expect((await request(server.app).post(messagesPath(conversationId)).set('Authorization', 'Bearer ' + session.accessToken).send({ clientMessageId: key(), body: text })).status).toBe(401);
    await expect(connectSocket(server.url, session.accessToken)).rejects.toMatchObject({ data: { error: { code: 'UNAUTHORIZED' } } });
    const first = waitForEvent(sa, 'message:created'); expect((await sendMessage(server.app, a, conversationId, { clientMessageId: key(), body: text })).status).toBe(201); await first;
    const second = waitForEvent(sa, 'message:created'); expect((await socketSend(sa)).ok).toBe(true); await second;
    await expectNoEvent(sb, 'message:created'); expect(seen).toHaveLength(0); expect(await rowCount()).toBe(2);
    for (const secret of [session.accessToken, session.refreshToken, text]) expect(server.logs().includes(secret)).toBe(false);
  });
  it('SEC-MSG-09: database revocation without a local notification excludes a room recipient on the next broadcast', async () => {
    const sb = await joined(b); const sa = await joined(a); const seen = recordEvents(sb, 'message:created');
    await prisma.session.update({ where: { id: claimsOf(b.accessToken).sessionId }, data: { revokedAt: new Date() } });
    const delivered = waitForEvent(sa, 'message:created'); expect((await sendMessage(server.app, a, conversationId, { clientMessageId: key(), body: text })).status).toBe(201); await delivered;
    await expectNoEvent(sb, 'message:created'); expect(seen).toHaveLength(0); expect((await listMessages(server.app, b, conversationId)).status).toBe(401);
  });
  it('SEC-MSG-10: participation removed after join blocks delivery, history, send and rejoin', async () => {
    const sb = await joined(b); const sa = await joined(a); const seen = recordEvents(sb, 'message:created');
    await prisma.conversationParticipant.deleteMany({ where: { conversationId, userId: b.user.id } });
    const delivered = waitForEvent(sa, 'message:created'); expect((await sendMessage(server.app, a, conversationId, { clientMessageId: key(), body: text })).status).toBe(201); await delivered;
    expect(await ack(sb, 'conversation:join', { conversationId })).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(await socketSend(sb)).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect((await listMessages(server.app, b, conversationId)).status).toBe(404);
    expect((await sendMessage(server.app, b, conversationId, { clientMessageId: key(), body: text })).status).toBe(404);
    expect((await listConversations(server.app, b)).body.items).toEqual([]);
    await expectNoEvent(sb, 'message:created'); expect(seen).toHaveLength(0); expect(await rowCount()).toBe(1);
  });
  it('SEC-MSG-11: expiry after opening a socket prevents later room delivery', async () => {
    const now = Date.now();
    const short = await createAccessTokenService(server.config, () => new Date(now - (ACCESS_TOKEN_TTL_SECONDS - 5) * 1000)).sign(claimsOf(b.accessToken));
    const sb = await joined(b, short.token); const sa = await joined(a); const seen = recordEvents(sb, 'message:created');
    const gone = waitForDisconnect(sb, 8000);
    await new Promise(resolve => setTimeout(resolve, Math.max(0, short.expiresAt.getTime() - Date.now() + 20)));
    const delivered = waitForEvent(sa, 'message:created'); expect((await socketSend(sa)).ok).toBe(true); await delivered;
    await gone; await expectNoEvent(sb, 'message:created'); expect(seen).toHaveLength(0);
    expect((await request(server.app).get(messagesPath(conversationId)).set('Authorization', 'Bearer ' + short.token)).status).toBe(401);
  });
  it('SEC-MSG-12: 2000 Unicode points succeed and 2001 fail on both transports without extra rows', async () => {
    const sa = await joined(a); const body = '😀'.repeat(2000);
    expect((await sendMessage(server.app, a, conversationId, { clientMessageId: key(), body })).status).toBe(201);
    expect((await socketSend(sa, body)).ok).toBe(true);
    const bad = 'é'.repeat(2001);
    expect((await sendMessage(server.app, a, conversationId, { clientMessageId: key(), body: bad })).status).toBe(400);
    expect(await socketSend(sa, bad)).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } }); expect(await rowCount()).toBe(2);
  });
  it('SEC-MSG-13: excessive envelope is rejected before persistence on REST and socket', async () => {
    const sa = await joined(a); const body = 'a' + '\u0001'.repeat(1998) + 'a';
    expect(Buffer.byteLength(JSON.stringify({ conversationId, clientMessageId: key(), body }), 'utf8')).toBeGreaterThan(8192);
    const rest = await sendMessage(server.app, a, conversationId, { clientMessageId: key(), body }); expect(rest.status).toBe(413);
    const outcome = await socketSend(sa, body).then(r => r.ok ? 'accepted' : r.error.code, () => sa.connected ? 'timeout' : 'disconnected');
    expect(['PAYLOAD_TOO_LARGE', 'disconnected']).toContain(outcome); expect(await rowCount()).toBe(0);
  });
  it('SEC-MSG-14: actual 30-per-user budget is shared across REST and socket with server retry delays', async () => {
    expect(MESSAGES_PER_USER_PER_MINUTE).toBe(30); const sa = await joined(a);
    for (let i = 0; i < 15; i++) {
      expect((await sendMessage(server.app, a, conversationId, { clientMessageId: key(), body: text })).status).toBe(201);
      expect((await socketSend(sa)).ok).toBe(true);
    }
    const denied = await socketSend(sa); expect(denied).toMatchObject({ ok: false, error: { code: 'RATE_LIMITED' }, retryAfterSeconds: expect.any(Number) });
    if (!denied.ok) { expect(denied.retryAfterSeconds).toBeGreaterThanOrEqual(1); expect(denied.retryAfterSeconds).toBeLessThanOrEqual(60); }
    const rest = await sendMessage(server.app, a, conversationId, { clientMessageId: key(), body: text }); expect(rest.status).toBe(429); expect(rest.headers['retry-after']).toMatch(/^[1-9]\d*$/);
    expect(await rowCount()).toBe(30);
  });
  it('SEC-MSG-15: actual 40-per-conversation budget combines both participants and transports', async () => {
    expect(MESSAGES_PER_CONVERSATION_PER_MINUTE).toBe(40); const sb = await joined(b);
    for (let i = 0; i < 20; i++) {
      expect((await sendMessage(server.app, a, conversationId, { clientMessageId: key(), body: text })).status).toBe(201);
      expect((await socketSend(sb)).ok).toBe(true);
    }
    expect(await socketSend(sb)).toMatchObject({ ok: false, error: { code: 'RATE_LIMITED' } });
    const rest = await sendMessage(server.app, a, conversationId, { clientMessageId: key(), body: text }); expect(rest.status).toBe(429); expect(await rowCount()).toBe(40);
  });
  it.each([['NUL', 'a\u0000b'], ['high surrogate', '\ud800'], ['low surrogate', '\udfff']])('SEC-MSG-16 %s: socket refuses nonpersistable text before storage', async (_label, body) => {
    const sa = await joined(a); const sb = await joined(b); const seen = recordEvents(sb, 'message:created');
    expect(await socketSend(sa, body)).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    await expectNoEvent(sb, 'message:created'); expect(seen).toHaveLength(0); expect(await rowCount()).toBe(0);
  });

});
