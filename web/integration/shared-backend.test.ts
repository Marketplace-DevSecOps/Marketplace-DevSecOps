import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { io, type Socket } from 'socket.io-client';
import { api, getAccessToken } from '../src/services/api';
import { createRealtimeSocket, realtime } from '../src/services/realtime';
import { mergeMessages, resumeHistory } from '../src/services/messageHistory';
import type { Message } from '../src/domain';
import { createServices } from '../../mobile/src/services/serviceFactory';

// Real Web modules + real mobile modules against real PostgreSQL/backend.
// The Node cookie adapter below is NOT a browser's native cookie implementation.
const required = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error('Use backend/scripts/validate-mobile-local.mjs --team');
  return value;
};
const base = required('VITE_API_BASE_URL');
const password = required('TEAM_TEST_PASSWORD');
const conversation = required('TEAM_TEST_CONVERSATION_ID');
const config = { mode: 'real' as const, baseURL: base, timeoutMs: 10000 };
const publicMobile = createServices(config);
let mobile: ReturnType<typeof createServices>, mobileToken: string, mobileRefresh: string, buyerId: string, sellerId: string;
let webSocket: Socket, mobileSocket: Socket;
const sockets: Socket[] = [];
const cookies = new Map<string, string>();
const originalFetch = globalThis.fetch;
let current: Message[] = [];
const connect = async (socket: Socket) => {
  sockets.push(socket);
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Connection deadline')), 10000);
    socket.once('connect', () => { clearTimeout(timer); resolve(); });
    socket.once('connect_error', () => { clearTimeout(timer); reject(new Error('Connection refused')); });
    socket.connect();
  });
  return socket;
};
function event(socket: Socket, clientMessageId: string) {
  return new Promise<Message>((resolve, reject) => {
    const handler = (value: Message) => {
      if (value.conversationId !== conversation || value.clientMessageId !== clientMessageId) return;
      socket.off('message:created', handler); clearTimeout(timer); resolve(value);
    };
    const timer = setTimeout(() => { socket.off('message:created', handler); reject(new Error('Event deadline')); }, 10000);
    socket.on('message:created', handler);
  });
}
// Vitest runs these non-concurrent tests in declaration order.
describe('Actual Web and mobile service integration', () => {
  beforeAll(async () => {
    vi.stubGlobal('document', { get cookie() { return cookies.has('mp_csrf') ? `mp_csrf=${cookies.get('mp_csrf')}` : ''; } });
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.origin !== new URL(base).origin) throw new Error('Unexpected test destination');
      const headers = new Headers(init?.headers); headers.set('Origin', 'http://localhost:5173');
      if (url.pathname.startsWith('/api/v1/auth/')) headers.set('Cookie', [...cookies].map(([key, value]) => `${key}=${value}`).join('; '));
      const response = await originalFetch(input, { ...init, headers });
      for (const raw of response.headers.getSetCookie()) {
        const pair = raw.split(';')[0]!, equal = pair.indexOf('=');
        const key = pair.slice(0, equal), value = pair.slice(equal + 1);
        if (!value) cookies.delete(key); else cookies.set(key, value);
      }
      return response;
    });
    const login = await publicMobile.auth.login({ email: required('TEAM_TEST_A_EMAIL'), password });
    mobileToken = login.accessToken; mobileRefresh = login.refreshToken; buyerId = login.user.id;
    mobile = createServices(config, { accessToken: () => mobileToken });
  });
  afterAll(async () => {
    for (const socket of sockets) socket.removeAllListeners().disconnect();
    try { if (getAccessToken()) await api.logout(); } finally {
      if (mobileRefresh) await publicMobile.auth.logout({ refreshToken: mobileRefresh });
      cookies.clear(); vi.unstubAllGlobals();
    }
  });
  it('TEAM-REAL-01 authenticates Web B and mobile A on the same catalogue', async () => {
    const user = await api.login({ email: required('TEAM_TEST_B_EMAIL'), password }); sellerId = user.id;
    expect((await api.me()).id).toBe(user.id);
    const id = required('TEAM_TEST_PRODUCT_ID');
    expect(await api.product(id)).toEqual(await mobile.products.get(id));
    expect((await api.categories()).items).toEqual((await mobile.categories.list()).items);
    expect((await api.conversations()).items.some(item => item.id === conversation)).toBe(true);
    webSocket = await connect(createRealtimeSocket());
    mobileSocket = await connect(io(new URL(base).origin, { auth: { accessToken: mobileToken }, autoConnect: false, reconnection: false, forceNew: true }));
    await realtime.join(webSocket, conversation); await realtime.join(mobileSocket, conversation);
  });
  it('TEAM-REAL-02 compares mobile REST to Web event and Web send to mobile event', async () => {
    const mobileKey = randomUUID(), replyKey = randomUUID();
    const webEvent = event(webSocket, mobileKey);
    const sent = await mobile.messages.send(conversation, { clientMessageId: mobileKey, body: 'Fictitious mobile to Web' });
    expect(await webEvent).toEqual(sent);
    const mobileEvent = event(mobileSocket, replyKey);
    const reply = await realtime.send(webSocket, conversation, 'Fictitious Web to mobile', replyKey, sellerId);
    expect(await mobileEvent).toEqual(reply);
    expect(sent.senderId).toBe(buyerId); expect(reply.seq).toBe(sent.seq + 1);
  });
  it('TEAM-REAL-03 retains idempotence for repeated Web REST sends', async () => {
    const key = randomUUID(), body = 'Fictitious Web idempotent request';
    const first = await api.sendMessage(conversation, body, key);
    expect(await api.sendMessage(conversation, body, key)).toEqual(first);
    await expect(api.sendMessage(conversation, 'Different content', key)).rejects.toMatchObject({ status: 409 });
  });
  it('TEAM-REAL-04 paginates Web recovery and compares canonical histories on both clients', async () => {
    current = (await api.messages(conversation, 0)).items;
    webSocket.disconnect();
    for (let index = 0; index < 3; index++) await mobile.messages.send(conversation, { clientMessageId: randomUUID(), body: `Fictitious missed ${index}` });
    webSocket = await connect(createRealtimeSocket());
    webSocket.on('message:created', message => { current = mergeMessages(current, [message], conversation); });
    const { lastMessageSeq } = await realtime.join(webSocket, conversation);
    const signal = new AbortController().signal;
    const queries: Array<{ afterSeq?: number; cursor?: string }> = [];
    await resumeHistory({ current: () => current, target: lastMessageSeq, signal,
      load: async (afterSeq, cursor) => {
        queries.push({ afterSeq, cursor });
        // A small actual server page forces cursor pagination during recovery.
        return api.messages(conversation, afterSeq, signal, cursor, 2);
      }, merge: page => { current = mergeMessages(current, page.items, conversation); } });
    expect(queries.length).toBeGreaterThan(1);
    expect(queries.slice(1).every(query => query.afterSeq === undefined && query.cursor)).toBe(true);
    const canonical = (await mobile.messages.list(conversation, { afterSeq: 0, limit: 100 })).items;
    expect(current).toEqual(canonical);
    expect((await api.messages(conversation, 0)).items).toEqual(canonical);
    expect(new Set(current.map(item => item.id)).size).toBe(current.length);
  });
  it('TEAM-REAL-05 explicitly identifies the test assistant provider', async () => {
    const response = await api.assistant('Bonjour');
    expect(response.mode).toBe('mock');
    expect(response.reply.length).toBeGreaterThan(0);
  });
  it('TEAM-REAL-06 revokes Web B then refuses REST and room access for C', async () => {
    const disconnected = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Revocation deadline')), 10000);
      webSocket.once('disconnect', () => { clearTimeout(timer); resolve(); });
    });
    await api.logout(); await disconnected;
    await api.login({ email: required('TEAM_TEST_C_EMAIL'), password });
    expect((await api.conversations()).items).toEqual([]);
    await expect(api.messages(conversation, 0)).rejects.toMatchObject({ status: 404 });
    const third = await connect(createRealtimeSocket());
    await expect(realtime.join(third, conversation)).rejects.toMatchObject({ status: 404 });
  });
});
