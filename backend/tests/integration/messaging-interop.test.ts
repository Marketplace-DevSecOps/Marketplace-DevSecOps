// Real backend + PostgreSQL with protocol probes. No Web UI or native Expo is claimed.
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createInteropClient, ProbeError } from '../helpers/interopClient.js';
import { webCookieRequest, webLogin } from '../helpers/auth.js';
import { listConversations, listMessages, openConversationId, publishProduct, sendMessage } from '../helpers/messaging.js';
import { signIn, type Member } from '../helpers/products.js';
import { ack, connectSocket, expectNoEvent, recordEvents, startTestServer, waitForDisconnect, waitForEvent, type TestServer } from '../helpers/realtime.js';
import { createCategory, createTestPrisma, truncateAll } from '../helpers/testDb.js';
import { ALLOWED_ORIGIN } from '../helpers/testApp.js';

const prisma = createTestPrisma();
let server: TestServer; let a: Member; let b: Member; let c: Member; let conversationId: string;
let webCookies: string[];
const clients: ReturnType<typeof createInteropClient>[] = [];
async function probe(member: Member, web = false) {
  const socket = await connectSocket(server.url, member.accessToken, web ? { extraHeaders: { Origin: ALLOWED_ORIGIN } } : {});
  const queries: Record<string, string | number>[] = [];
  const client = createInteropClient({ socket, userId: member.user.id,
    load: async (id, query, signal) => {
      if (signal.aborted) throw new ProbeError('CANCELLED'); queries.push({ ...query });
      const response = await listMessages(server.app, member, id, query);
      if (response.status !== 200) throw new ProbeError((response.body.error as { code: string }).code);
      return response.body as unknown;
    } });
  clients.push(client); return { client, socket, queries };
}
const rows = () => prisma.message.findMany({ where: { conversationId }, orderBy: { seq: 'asc' } });
async function assertSame(...probes: Awaited<ReturnType<typeof probe>>[]) {
  const history = await listMessages(server.app, a, conversationId, { afterSeq: 0, limit: 100 });
  expect(history.status).toBe(200);
  for (const p of probes) {
    expect(p.client.snapshot().messages).toEqual(history.body.items);
    expect(new Set(p.client.snapshot().messages.map(m => m.id)).size).toBe(history.body.items.length);
    expect(p.client.snapshot().contiguousSeq).toBe(history.body.items.length);
  }
  const stored = await rows();
  expect(stored.map(m => ({ id: m.id, seq: m.seq, body: m.body, senderId: m.senderId, clientMessageId: m.clientMessageId })))
    .toEqual((history.body.items as Record<string, unknown>[]).map(m => ({ id: m.id, seq: m.seq, body: m.body, senderId: m.senderId, clientMessageId: m.clientMessageId })));
}
beforeAll(async () => { await prisma.$connect(); });
beforeEach(async () => {
  await truncateAll(prisma); server = await startTestServer({ prisma, captureLogs: true });
  a = await signIn(server.app, 'Acheteur fictif A'); b = await signIn(server.app, 'Vendeur fictif B'); c = await signIn(server.app, 'Tiers fictif C');
  const web = await webLogin(server.app, b.user.email); webCookies = web.cookies;
  b = { ...b, accessToken: web.accessToken, auth: { Authorization: 'Bearer ' + web.accessToken } };
  const category = await createCategory(prisma); const productId = await publishProduct(server.app, b, category.id);
  conversationId = await openConversationId(server.app, a, productId);
});
afterEach(async () => { clients.splice(0).forEach(client => client.dispose()); await server.close(); });
afterAll(async () => { await truncateAll(prisma); await prisma.$disconnect(); });

describe('Mobile/Web protocol probes against the shared backend', { timeout: 30000 }, () => {
  it('INT-MSG-01: buyer mobile protocol reaches seller with a real Web login and identical canonical fields', async () => {
    const mobile = await probe(a); const web = await probe(b, true);
    await mobile.client.select(conversationId); await web.client.select(conversationId);
    const event = waitForEvent(web.socket, 'message:created');
    const sent = await mobile.client.send(randomUUID(), '  Bonjour é 👋\r\nTexte <b>non exécutable</b>  ');
    expect(await event).toEqual(sent); expect(sent.body).toBe('Bonjour é 👋\nTexte <b>non exécutable</b>');
    expect(sent.senderId).toBe(a.user.id); await assertSame(mobile, web);
  });
  it('INT-MSG-02: Web socket and REST replies reach mobile using the same DTO', async () => {
    const mobile = await probe(a); const web = await probe(b, true);
    await mobile.client.select(conversationId); await web.client.select(conversationId);
    const first = waitForEvent(mobile.socket, 'message:created');
    expect(await firstAfter(web.client.send(randomUUID(), 'Réponse Web fictive'), first)).toMatchObject({ senderId: b.user.id });
    const second = waitForEvent(mobile.socket, 'message:created'); const onWeb = waitForEvent(web.socket, 'message:created');
    const rest = await sendMessage(server.app, b, conversationId, { clientMessageId: randomUUID(), body: 'Secours REST fictif' });
    expect(rest.status).toBe(201); expect(await second).toEqual(rest.body); expect(await onWeb).toEqual(rest.body);
    await assertSame(mobile, web);
  });
  it('INT-MSG-03: simultaneous tabs/devices share one canonical sequence without duplicate rows', async () => {
    const all = await Promise.all([probe(a), probe(a), probe(b, true), probe(b, true)]);
    await Promise.all(all.map(p => p.client.select(conversationId)));
    const mobile = all[0]; const web = all[2]; if (!mobile || !web) throw new Error('Missing protocol probe');
    await Promise.all([mobile.client.send(randomUUID(), 'Mobile A fictif'), web.client.send(randomUUID(), 'Web B fictif')]);
    // Explicit catch-up also covers publication arriving after the sender acknowledgement.
    await Promise.all(all.map(p => p.client.recover())); await assertSame(...all);
    expect((await rows()).map(m => m.seq)).toEqual([1, 2]);
  });
  it('INT-MSG-04: switching conversation leaves the old room and ignores its messages', async () => {
    const mobile = await probe(a); const web = await probe(b, true);
    await mobile.client.select(conversationId); await web.client.select(conversationId);
    await mobile.client.send(randomUUID(), 'Ancienne conversation fictive');
    const category = await createCategory(prisma); const product = await publishProduct(server.app, b, category.id);
    const other = await openConversationId(server.app, a, product); await web.client.select(other);
    expect(web.client.snapshot().messages).toEqual([]); const seen = recordEvents(web.socket, 'message:created');
    await mobile.client.send(randomUUID(), 'Ne doit pas entrer dans la nouvelle vue'); await expectNoEvent(web.socket, 'message:created');
    expect(seen).toHaveLength(0); expect(web.client.snapshot().messages).toEqual([]);
    await web.client.send(randomUUID(), 'Autre conversation fictive'); expect(web.client.snapshot().messages).toHaveLength(1);
    expect(web.client.snapshot().messages[0]?.conversationId).toBe(other);
  });
  it('INT-MSG-05: reconnect reauthorizes join and paginates REST from the last contiguous sequence', async () => {
    const mobile = await probe(a); const web = await probe(b, true);
    await mobile.client.select(conversationId); await web.client.select(conversationId);
    await mobile.client.send(randomUUID(), 'Avant coupure fictive'); await web.client.recover(); web.socket.disconnect();
    expect(web.client.snapshot().synchronized).toBe(false);
    for (let i = 0; i < 5; i++) await mobile.client.send(randomUUID(), 'Pendant coupure fictive ' + String(i));
    const connected = waitForEvent(web.socket, 'connect'); web.socket.connect(); await connected;
    const start = web.queries.length; await web.client.resume();
    expect(web.queries.slice(start)[0]).toEqual({ afterSeq: 1, limit: 2 });
    expect(web.queries.slice(start)).toHaveLength(3);
    expect(web.queries.slice(start + 1).every(q => typeof q.cursor === 'string' && q.afterSeq === undefined)).toBe(true);
    expect(web.client.snapshot().synchronized).toBe(true); await assertSame(mobile, web);
  });
  it('INT-MSG-06: lost acknowledgement replay keeps its id and never broadcasts or stores twice', async () => {
    const mobile = await probe(a); const web = await probe(b, true);
    await mobile.client.select(conversationId); await web.client.select(conversationId);
    const key = randomUUID(); const seen = recordEvents(web.socket, 'message:created'); const event = waitForEvent(web.socket, 'message:created');
    // Intentionally discard the first ACK while still providing its required callback.
    mobile.socket.emit('message:send', { conversationId, clientMessageId: key, body: 'Accusé perdu fictif' }, () => undefined);
    const original = await event;
    expect(await mobile.client.send(key, 'Accusé perdu fictif')).toEqual(original);
    const replay = await sendMessage(server.app, a, conversationId, { clientMessageId: key, body: 'Accusé perdu fictif' });
    expect(replay.status).toBe(200); expect(replay.body).toEqual(original);
    await expect(mobile.client.send(key, 'Contenu différent fictif')).rejects.toMatchObject({ code: 'CONFLICT' });
    await expectNoEvent(web.socket, 'message:created'); expect(seen).toHaveLength(1); await assertSame(mobile, web);
  });
  it('INT-MSG-07: C cannot list/read/send/join the A-B conversation or receive its broadcasts', async () => {
    const mobile = await probe(a); const third = await probe(c, true); await mobile.client.select(conversationId);
    await expect(third.client.select(conversationId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await listConversations(server.app, c)).body.items).toEqual([]);
    expect((await listMessages(server.app, c, conversationId)).status).toBe(404);
    expect((await sendMessage(server.app, c, conversationId, { clientMessageId: randomUUID(), body: 'Refus fictif' })).status).toBe(404);
    expect(await ack(third.socket, 'message:send', { conversationId, clientMessageId: randomUUID(), body: 'Refus fictif' })).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    const seen = recordEvents(third.socket, 'message:created'); await mobile.client.send(randomUUID(), 'Privé A-B fictif');
    await expectNoEvent(third.socket, 'message:created'); expect(seen).toEqual([]); expect(third.client.snapshot().messages).toEqual([]);
  });
  it('INT-MSG-08: real Web logout disconnects old session; switching to C keeps no B messages/listeners', async () => {
    const mobile = await probe(a); const web = await probe(b, true); await mobile.client.select(conversationId); await web.client.select(conversationId);
    await mobile.client.send(randomUUID(), 'Donnée de B fictive'); await web.client.recover();
    const gone = waitForDisconnect(web.socket); expect((await webCookieRequest(server.app, '/auth/logout', webCookies)).status).toBe(204); await gone;
    web.client.dispose(); expect(web.client.snapshot().messages).toEqual([]); expect(web.socket.listeners('message:created')).toHaveLength(0);
    const third = await probe(c, true); await expect(third.client.select(conversationId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await mobile.client.send(randomUUID(), 'Après changement fictif'); expect(third.client.snapshot().messages).toEqual([]);
    for (const secret of [a.accessToken, b.accessToken, c.accessToken, 'Donnée de B fictive']) expect(server.logs()).not.toContain(secret);
  });
});

async function firstAfter(operation: Promise<unknown>, event: Promise<unknown>) { const sent = await operation; const received = await event; expect(received).toEqual(sent); return received; }
