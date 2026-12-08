import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import { attachMessagingSocket, MessagingRateLimitError, realtimeRequestBaseUrl, type MessagingDependencies, type SocketAck } from '../../src/modules/realtime/messaging.socket.js';
import { createSessionEvents } from '../../src/modules/auth/session-events.js';
import { AppError } from '../../src/middlewares/errors.js';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const conversationId = '55555555-5555-4555-8555-555555555555';
const clientMessageId = '66666666-6666-4666-8666-666666666666';
const canonical = { id: '77777777-7777-4777-8777-777777777777', conversationId,
  clientMessageId, senderId: A, body: 'Bonjour fictif', seq: 1, createdAt: '2026-11-30T10:00:00.000Z' };
let clock = Date.now();
// Explicit authentication double: cryptography belongs to Mohamed's token tests.
const credentials = new Map<string, { userId: string; sessionId: string; until: number }>();
const tokens = {
  async sign(claims: { userId: string; sessionId: string }) {
    const token = 'fixture-' + credentials.size;
    credentials.set(token, { ...claims, until: clock + 600000 });
    return { token };
  },
  async verify(token: string) {
    const claims = credentials.get(token);
    if (!claims || claims.until <= clock) throw new AppError('UNAUTHORIZED');
    return { userId: claims.userId, sessionId: claims.sessionId };
  },
};
const events = createSessionEvents();
const active = new Set<string>();
const clients: Socket[] = [];
const messaging = {
  requireParticipant: vi.fn<MessagingDependencies['requireParticipant']>(),
  consumeSendAttempt: vi.fn<MessagingDependencies['consumeSendAttempt']>(),
  send: vi.fn<MessagingDependencies['send']>(),
};
let transport: ReturnType<typeof attachMessagingSocket>;
let url: string;
beforeEach(async () => {
  clock = Date.now(); active.clear(); active.add(A); active.add(B); active.add(C);
  messaging.requireParticipant.mockReset().mockImplementation(async (id) => {
    if (id !== A && id !== B) throw new AppError('NOT_FOUND');
    return { lastMessageSeq: 0 };
  });
  messaging.consumeSendAttempt.mockReset().mockResolvedValue();
  messaging.send.mockReset().mockResolvedValue({ message: canonical, created: true });
  const server = createServer();
  transport = attachMessagingSocket(server, { tokens, sessionEvents: events, messaging,
    sessions: { findActiveSession: async (_sid, userId) => active.has(userId) ? { userId, role: 'USER' } : null },
    allowedOrigins: ['https://web.example.invalid'],
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
});
afterEach(async () => { clients.splice(0).forEach((socket) => socket.disconnect()); await transport.close(); });
async function client(user = A, options: Record<string, unknown> = {}) {
  const token = (await tokens.sign({ userId: user, sessionId: user })).token;
  const socket = connect(url, { forceNew: true, reconnection: false, transports: ['websocket'],
    auth: { accessToken: token }, ...options });
  clients.push(socket);
  return new Promise<Socket>((resolve, reject) => { socket.once('connect', () => resolve(socket)); socket.once('connect_error', reject); });
}
function ack(socket: Socket, name: string, payload: unknown): Promise<SocketAck> {
  return socket.timeout(2000).emitWithAck(name, payload);
}
function serverPeer(socket: Socket) {
  const peer = socket.id ? transport.io.sockets.sockets.get(socket.id) : undefined;
  if (!peer) throw new Error('Expected a connected fixture socket');
  return peer;
}
async function joinedPair() {
  const a = await client(A); const b = await client(B); const c = await client(C);
  await ack(a, 'conversation:join', { conversationId }); await ack(b, 'conversation:join', { conversationId });
  return { a, b, c };
}

it('uses HTTPS for request URL parsing and rejects an insecure configured base URL', () => {
  expect(realtimeRequestBaseUrl({})).toBe('https://socket.invalid');
  expect(realtimeRequestBaseUrl({ REALTIME_REQUEST_BASE_URL: 'https://localhost:3000' })).toBe('https://localhost:3000');
  expect(() => realtimeRequestBaseUrl({ REALTIME_REQUEST_BASE_URL: 'http://localhost:3000' })).toThrow('must use HTTPS');
});

it.each([{ auth: {} }, { auth: { accessToken: 'invalid' } }, { auth: { accessToken: 'invalid', userId: A } }])(
  'refuses a connection with malformed or invalid credentials', async (options) => {
    await expect(client(A, options)).rejects.toMatchObject({ data: { error: { code: 'UNAUTHORIZED', correlationId: expect.any(String) } } });
  },
);
it('refuses a valid JWT attached to a revoked session', async () => {
  active.delete(A);
  await expect(client(A)).rejects.toMatchObject({ data: { error: { code: 'UNAUTHORIZED' } } });
});
it('rejects credentials in URL query and a forbidden Web origin', async () => {
  await expect(client(A, { query: { accessToken: 'forbidden-in-url' } })).rejects.toBeDefined();
  await expect(client(A, { extraHeaders: { Origin: 'https://evil.example.invalid' } })).rejects.toBeDefined();
});
it('supports authorized polling connections and idempotent leave, with server-derived rooms', async () => {
  const socket = await client(A, { transports: ['polling'] });
  expect(await ack(socket, 'conversation:join', { conversationId })).toEqual({ ok: true, data: { conversationId, lastMessageSeq: 0 } });
  expect(serverPeer(socket).rooms.has('conversation:' + conversationId)).toBe(true);
  expect(await ack(socket, 'conversation:leave', { conversationId })).toMatchObject({ ok: true });
  expect(await ack(socket, 'conversation:leave', { conversationId })).toMatchObject({ ok: true });
  expect(serverPeer(socket).rooms.has('conversation:' + conversationId)).toBe(false);
});
it('denies room entry to a third party and refuses an arbitrary room name', async () => {
  const socket = await client(C);
  expect(await ack(socket, 'conversation:join', { conversationId })).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
  expect(await ack(socket, 'conversation:join', { conversationId, room: 'private' })).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
  expect(serverPeer(socket).rooms.size).toBe(1);
});
it('rejects a forged sender and never calls persistence for that payload', async () => {
  const socket = await client(A);
  expect(await ack(socket, 'message:send', { conversationId, clientMessageId, body: 'Bonjour fictif', senderId: B }))
    .toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
  expect(messaging.send).not.toHaveBeenCalled();
});
it('derives sender from the session, normalizes text and broadcasts only to authorized participants', async () => {
  const { a, b, c } = await joinedPair();
  // Simulate an obsolete/incorrect room membership: delivery still checks authorization.
  await serverPeer(c).join('conversation:' + conversationId);
  const seenA = vi.fn(); const seenB = vi.fn(); const seenC = vi.fn();
  a.on('message:created', seenA); b.on('message:created', seenB); c.on('message:created', seenC);
  expect(await ack(a, 'message:send', { conversationId, clientMessageId, body: ' Bonjour fictif\r\n' }))
    .toEqual({ ok: true, data: canonical });
  await ack(b, 'conversation:leave', { conversationId }); await ack(c, 'conversation:leave', { conversationId });
  expect(messaging.send).toHaveBeenCalledWith({ senderId: A, conversationId, clientMessageId, body: 'Bonjour fictif' });
  expect(messaging.consumeSendAttempt).toHaveBeenCalledWith(A);
  expect(seenA).toHaveBeenCalledTimes(1); expect(seenB).toHaveBeenCalledTimes(1); expect(seenC).not.toHaveBeenCalled();
});
it('sends no acknowledgement or broadcast before the persistence promise succeeds', async () => {
  const { a, b } = await joinedPair();
  let commit!: (receipt: { message: typeof canonical; created: boolean }) => void;
  let started!: () => void; const called = new Promise<void>((resolve) => { started = resolve; });
  messaging.send.mockImplementationOnce(() => { started(); return new Promise((resolve) => { commit = resolve; }); });
  const seen = vi.fn(); b.on('message:created', seen); const response = vi.fn();
  const pending = ack(a, 'message:send', { conversationId, clientMessageId, body: canonical.body }).then(response);
  await called; expect(seen).not.toHaveBeenCalled(); expect(response).not.toHaveBeenCalled();
  commit({ message: canonical, created: true }); await pending;
  await ack(b, 'conversation:leave', { conversationId }); expect(seen).toHaveBeenCalledTimes(1);
});
it('normalizes persistence exceptions without any broadcast or internal leak', async () => {
  const { a, b } = await joinedPair(); const seen = vi.fn(); b.on('message:created', seen);
  messaging.send.mockRejectedValueOnce(new Error('postgres://private-secret SQL failed'));
  const result = await ack(a, 'message:send', { conversationId, clientMessageId, body: canonical.body });
  expect(result).toMatchObject({ ok: false, error: { code: 'INTERNAL_ERROR' } });
  expect(JSON.stringify(result)).not.toContain('private-secret');
  await ack(b, 'conversation:leave', { conversationId }); expect(seen).not.toHaveBeenCalled();
});
it('acknowledges an idempotent replay without rebroadcasting it', async () => {
  const { a, b } = await joinedPair(); const seen = vi.fn(); b.on('message:created', seen);
  messaging.send.mockResolvedValueOnce({ message: canonical, created: false });
  expect(await ack(a, 'message:send', { conversationId, clientMessageId, body: canonical.body })).toEqual({ ok: true, data: canonical });
  await ack(b, 'conversation:leave', { conversationId }); expect(seen).not.toHaveBeenCalled();
});
it('normalizes quota delays and does not call persistence on quota rejection', async () => {
  const socket = await client(A); messaging.consumeSendAttempt.mockRejectedValueOnce(new MessagingRateLimitError(12));
  expect(await ack(socket, 'message:send', { conversationId, clientMessageId, body: canonical.body }))
    .toMatchObject({ ok: false, error: { code: 'RATE_LIMITED' }, retryAfterSeconds: 12 });
  expect(messaging.send).not.toHaveBeenCalled();
});
it('disconnects revoked sessions and prevents a send in flight from restoring delivery', async () => {
  const { a, b } = await joinedPair();
  let commit!: (receipt: { message: typeof canonical; created: boolean }) => void;
  let started!: () => void; const called = new Promise<void>((resolve) => { started = resolve; });
  messaging.send.mockImplementationOnce(() => { started(); return new Promise((resolve) => { commit = resolve; }); });
  const seen = vi.fn(); b.on('message:created', seen);
  const pending = ack(a, 'message:send', { conversationId, clientMessageId, body: canonical.body });
  await called;
  const disconnected = new Promise<void>((resolve) => b.once('disconnect', () => resolve()));
  active.delete(B); events.emitRevoked({ userId: B, familyId: B, sessionIds: [B], reason: 'logout' });
  await disconnected; expect(b.connected).toBe(false);
  commit({ message: canonical, created: true });
  expect(await pending).toMatchObject({ ok: true });
  expect(seen).not.toHaveBeenCalled();
});
it('checks JWT expiration again on an operation after the handshake', async () => {
  const socket = await client(A); clock += 601000;
  expect(await ack(socket, 'conversation:join', { conversationId })).toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED' } });
});
it('exposes a post-commit publisher for the future REST adapter, without sending duplicates', async () => {
  const { b } = await joinedPair(); const seen = vi.fn(); b.on('message:created', seen);
  await transport.publishCommitted({ message: canonical, created: true });
  await transport.publishCommitted({ message: canonical, created: false });
  await ack(b, 'conversation:leave', { conversationId }); expect(seen).toHaveBeenCalledTimes(1);
});

it('rejects an invalid persistence result without blaming the client or broadcasting it', async () => {
  const { a, b } = await joinedPair(); const seen = vi.fn(); b.on('message:created', seen);
  messaging.send.mockResolvedValueOnce({ message: { ...canonical, seq: 0 }, created: true });
  expect(await ack(a, 'message:send', { conversationId, clientMessageId, body: canonical.body }))
    .toMatchObject({ ok: false, error: { code: 'INTERNAL_ERROR' } });
  await ack(b, 'conversation:leave', { conversationId }); expect(seen).not.toHaveBeenCalled();
});
it('ignores a forged message:created event instead of trusting it as a write', async () => {
  const { a, b } = await joinedPair(); const seen = vi.fn(); b.on('message:created', seen);
  a.emit('message:created', canonical);
  await ack(a, 'conversation:leave', { conversationId }); await ack(b, 'conversation:leave', { conversationId });
  expect(messaging.send).not.toHaveBeenCalled(); expect(seen).not.toHaveBeenCalled();
});

it.each([
  ['NUL', 'a\u0000b'], ['isolated high surrogate', '\ud800'], ['isolated low surrogate', '\udfff'],
])('rejects nonpersistable text %s before calling the persistence port', async (_label, body) => {
  const { a, b } = await joinedPair(); const seen = vi.fn(); b.on('message:created', seen);
  expect(await ack(a, 'message:send', { conversationId, clientMessageId, body }))
    .toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
  expect(messaging.send).not.toHaveBeenCalled(); expect(seen).not.toHaveBeenCalled();
});
it('rechecks a joined recipient whose session was invalidated without a notification', async () => {
  const { a, b } = await joinedPair(); const peer = serverPeer(b); const seen = vi.fn(); b.on('message:created', seen);
  expect(peer.rooms.has('conversation:' + conversationId)).toBe(true);
  active.delete(B); await transport.publishCommitted({ message: canonical, created: true });
  await ack(a, 'conversation:leave', { conversationId });
  expect(peer.rooms.has('conversation:' + conversationId)).toBe(false); expect(seen).not.toHaveBeenCalled();
});
it('rechecks participation at broadcast time and drops a stale room membership', async () => {
  const { a, b } = await joinedPair(); const peer = serverPeer(b); const seen = vi.fn(); b.on('message:created', seen);
  messaging.requireParticipant.mockImplementation(async (id) => {
    if (id !== A) throw new AppError('NOT_FOUND'); return { lastMessageSeq: 0 };
  });
  await transport.publishCommitted({ message: canonical, created: true }); await ack(a, 'conversation:leave', { conversationId });
  expect(peer.rooms.has('conversation:' + conversationId)).toBe(false); expect(seen).not.toHaveBeenCalled();
});
it('excludes a joined recipient whose token expires before a broadcast', async () => {
  const { a, b } = await joinedPair(); const peer = serverPeer(b); const seen = vi.fn(); b.on('message:created', seen);
  for (const value of credentials.values()) if (value.userId === B) value.until = clock;
  await transport.publishCommitted({ message: canonical, created: true }); await ack(a, 'conversation:leave', { conversationId });
  expect(peer.rooms.has('conversation:' + conversationId)).toBe(false); expect(seen).not.toHaveBeenCalled();
});
