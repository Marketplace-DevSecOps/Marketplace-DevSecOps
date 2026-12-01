import { createConversationController } from '../features/messages/conversationController';
import { createRealtimeManager } from '../services/realtime/realtimeManager';
import { ApiError } from '../services/errors';
import type { MessageDto, MessagesQuery, Page } from '../schemas/api';
import { FakeSocket, socketError } from './helpers/fakeSocket';
import { CLOCK, deferred, fixture, LOGIN_A, LOGIN_B, until, USER_A, USER_B } from './helpers/sessionFixture';

const ID = '55555555-5555-4555-8555-555555555555';
const uuid = (n: number) => '90000000-0000-4000-8000-' + n.toString(16).padStart(12, '0');
const message = (seq: number, patch: Partial<MessageDto> = {}): MessageDto => ({ id: uuid(seq), conversationId: ID,
  senderId: USER_B.id, clientMessageId: uuid(1000 + seq), seq, body: 'Message fictif ' + seq,
  createdAt: new Date(CLOCK + seq * 1000).toISOString(), ...patch });
const cleanups: (() => void)[] = [];
beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(CLOCK); });
afterEach(() => { cleanups.splice(0).reverse().forEach((f) => f()); jest.useRealTimers(); });
async function setup(initial: MessageDto[] = [], pageSize = 2) {
  const f = fixture(); await f.service.login(LOGIN_A);
  const server = [...initial]; const sockets: FakeSocket[] = [];
  let authorized = true; let cursorNumber = 0; let keyNumber = 9000;
  const cursors = new Map<string, number>();
  const manager = createRealtimeManager({ session: f.service, now: () => CLOCK, random: () => 1,
    configuration: () => ({ mode: 'real', baseURL: 'https://api.example.invalid/api/v1', timeoutMs: 1000 }),
    createSocket: () => { const socket = new FakeSocket(); sockets.push(socket); return socket; } });
  cleanups.push(manager.acquire()); await until(() => sockets.length === 1);
  const list = async (q: MessagesQuery, signal: AbortSignal): Promise<Page<MessageDto>> => {
    if (signal.aborted) throw new ApiError('cancelled');
    if (!authorized || f.service.getSnapshot().user?.id !== USER_A.id) throw new ApiError('not_found');
    expect(q.cursor === undefined || q.afterSeq === undefined).toBe(true);
    const after = q.cursor === undefined ? q.afterSeq ?? 0 : cursors.get(q.cursor)!;
    const rows = server.filter((m) => m.seq > after);
    const items = rows.slice(0, Math.min(pageSize, q.limit ?? 20));
    const nextCursor = rows.length > items.length ? 'cursor_' + (++cursorNumber) : null;
    if (nextCursor) cursors.set(nextCursor, items.at(-1)!.seq);
    return { items: items.map((m) => ({ ...m })), nextCursor };
  };
  const load = jest.fn(list);
  const send = jest.fn(async (payload: { clientMessageId: string; body: string }, signal: AbortSignal) => manager.sendMessage(ID, payload, { signal }));
  const c = createConversationController({ conversationId: ID, userId: USER_A.id, source: 'real', manager, load, send,
    createId: () => uuid(++keyNumber), now: () => CLOCK });
  cleanups.push(c.dispose); cleanups.push(f.service.registerPrivateCleanup(c.dispose));
  const focus = c.acquireFocus(); cleanups.push(focus); cleanups.push(manager.watchConversation(ID));
  await until(() => !c.getSnapshot().loading);
  async function connect() {
    const socket = sockets.at(-1)!; socket.fire('connect');
    const join = socket.emissions.find((e) => e.event === 'conversation:join')!;
    join.ack({ ok: true, data: { conversationId: ID, lastMessageSeq: server.at(-1)?.seq ?? 0 } });
    await until(() => c.getSnapshot().synchronized || c.getSnapshot().error !== null);
    return socket;
  }
  async function reconnect() {
    sockets.at(-1)!.fire('disconnect', 'transport close');
    await jest.advanceTimersByTimeAsync(1000); return connect();
  }
  function persist(payload: { clientMessageId?: string; body?: string }) {
    const previous = server.find((m) => m.senderId === USER_A.id && m.clientMessageId === payload.clientMessageId);
    if (previous) return previous;
    const m = message(server.length + 1, { senderId: USER_A.id, clientMessageId: payload.clientMessageId!, body: payload.body! });
    server.push(m); return m;
  }
  return { f, c, manager, sockets, server, load, send, list, connect, reconnect, persist, focus,
    forbid: () => { authorized = false; } };
}
it('paginates an authorized history to the end with exclusive afterSeq then cursor', async () => {
  const h = await setup(Array.from({ length: 7 }, (_, i) => message(i + 1))); await h.connect();
  expect(h.c.getSnapshot().messages).toEqual(h.server); expect(h.c.getSnapshot().contiguousSeq).toBe(7);
  expect(h.load.mock.calls.slice(0, 4).map(([q]) => q)).toEqual([{ afterSeq: 0, limit: 20 }, { cursor: 'cursor_1', limit: 20 }, { cursor: 'cursor_2', limit: 20 }, { cursor: 'cursor_3', limit: 20 }]);
});
it('recovers missed events from the contiguous prefix, never the maximum received', async () => {
  const h = await setup([message(1)]); const socket = await h.connect();
  const pending = deferred<Page<MessageDto>>(); h.load.mockReturnValueOnce(pending.promise);
  h.server.push(message(2), message(3), message(4)); socket.fire('message:created', message(4));
  expect(h.c.getSnapshot().contiguousSeq).toBe(1);
  expect(h.load.mock.calls.at(-1)![0]).toEqual({ afterSeq: 1, limit: 20 });
  pending.resolve({ items: [message(2), message(3)], nextCursor: 'resume' });
  h.load.mockImplementationOnce(async () => ({ items: [message(4)], nextCursor: null }));
  await until(() => h.c.getSnapshot().synchronized);
  expect(h.c.getSnapshot().messages).toEqual(h.server); expect(h.c.getSnapshot().rows).toHaveLength(4);
});
it('merges simultaneous events while catch-up pages are in flight and deduplicates REST/event overlap', async () => {
  const h = await setup([message(1)]); await h.connect();
  h.sockets[0]!.fire('disconnect', 'transport close'); h.server.push(message(2), message(3), message(4));
  await jest.advanceTimersByTimeAsync(1000);
  const pending = deferred<Page<MessageDto>>(); h.load.mockReturnValueOnce(pending.promise);
  const socket = h.sockets[1]!; socket.fire('connect'); socket.accept(0);
  await until(() => h.c.getSnapshot().loading); socket.fire('message:created', message(4)); socket.fire('message:created', message(3));
  pending.resolve({ items: [message(2), message(3), message(4)], nextCursor: null });
  await until(() => h.c.getSnapshot().contiguousSeq === 4 && !h.c.getSnapshot().loading);
  // The test join advertised 5, so an incomplete prefix must not be declared synchronized.
  expect(h.c.getSnapshot().synchronized).toBe(false);
  h.server.push(message(5)); await h.c.recover(); expect(h.c.getSnapshot().messages).toEqual(h.server);
  expect(h.c.getSnapshot().synchronized).toBe(true);
});
it('catches up missed messages only after a freshly authorized join after reconnect', async () => {
  const h = await setup([message(1)]); await h.connect(); const previous = h.load.mock.calls.length;
  h.sockets[0]!.fire('disconnect', 'transport close'); h.server.push(message(2), message(3));
  await jest.advanceTimersByTimeAsync(1000); h.sockets[1]!.fire('connect');
  expect(h.load).toHaveBeenCalledTimes(previous); expect(h.c.getSnapshot().synchronized).toBe(false);
  h.sockets[1]!.emissions[0]!.ack({ ok: true, data: { conversationId: ID, lastMessageSeq: 3 } });
  await until(() => h.c.getSnapshot().synchronized); expect(h.c.getSnapshot().messages).toEqual(h.server);
});
it.each(['before-send', 'after-persistence', 'before-ack'] as const)('preserves logical id and server history for a cut %s', async (where) => {
  const h = await setup(); const socket = await h.connect();
  if (where === 'before-send') socket.fire('disconnect', 'transport close');
  h.c.setDraft('Message à conserver'); const sending = h.c.submit();
  await until(() => where === 'before-send' ? !h.c.getSnapshot().sending : socket.emissions.some((e) => e.event === 'message:send'));
  const outgoing = socket.emissions.find((e) => e.event === 'message:send');
  if (where !== 'before-send') {
    const canonical = h.persist(outgoing!.payload);
    if (where === 'after-persistence') socket.fire('message:created', canonical);
    socket.fire('disconnect', 'transport close');
  }
  await sending;
  const logicalId = h.send.mock.calls[0]![0].clientMessageId;
  await jest.advanceTimersByTimeAsync(1000); const current = await h.connect();
  if (where === 'before-send') {
    const retrying = h.c.retrySend(logicalId); const attempt = current.emissions.find((e) => e.event === 'message:send')!;
    expect(attempt.payload).toMatchObject({ clientMessageId: logicalId, body: 'Message à conserver' });
    const canonical = h.persist(attempt.payload); attempt.ack({ ok: true, data: canonical }); await retrying;
  } else {
    expect(h.c.getSnapshot().rows[0]!.status).toBe('confirmed');
    await h.c.retrySend(logicalId); expect(current.emissions.filter((e) => e.event === 'message:send')).toHaveLength(0);
  }
  expect(h.c.getSnapshot().messages).toEqual(h.server); expect(h.server).toHaveLength(1);
});
it('retries an uncertain persisted mutation with exactly the same id when recovery is temporarily unavailable', async () => {
  const h = await setup(); const first = await h.connect(); h.c.setDraft('Envoi incertain'); const sending = h.c.submit();
  const initial = first.emissions.at(-1)!; const m = h.persist(initial.payload);
  first.fire('disconnect', 'transport close'); await sending;
  h.load.mockRejectedValueOnce(new ApiError('network'));
  await jest.advanceTimersByTimeAsync(1000); const socket = await h.connect();
  const retry = h.c.retrySend(initial.payload.clientMessageId!); const second = socket.emissions.at(-1)!;
  expect(second.payload).toEqual(initial.payload); second.ack({ ok: true, data: h.persist(second.payload) }); await retry;
  expect(h.server).toHaveLength(1); expect(h.c.getSnapshot().messages).toEqual([m]);
});
it.each(['ack-first', 'event-first'] as const)('reconciles %s and duplicates into a single canonical row', async (order) => {
  const h = await setup(); const socket = await h.connect(); h.c.setDraft('Bonjour'); const pending = h.c.submit();
  const entry = socket.emissions.at(-1)!; const canonical = h.persist(entry.payload);
  if (order === 'event-first') socket.fire('message:created', canonical);
  entry.ack({ ok: true, data: canonical }); await pending;
  socket.fire('message:created', canonical); socket.fire('message:created', canonical);
  expect(h.c.getSnapshot().rows).toHaveLength(1); expect(h.c.getSnapshot().messages).toEqual(h.server);
});
it.each(['', '   ', 'x'.repeat(2001), '\u0000', '\ud800'])('rejects empty, overlong or nonpersistable text before sending: %j', async (body) => {
  const h = await setup(); await h.connect(); h.c.setDraft(body); await h.c.submit();
  expect(h.send).not.toHaveBeenCalled(); expect(h.c.getSnapshot().fieldError).not.toBe('');
});
it('blocks repeated submission, preserves a newer draft and never confirms an error', async () => {
  const h = await setup(); const socket = await h.connect(); h.c.setDraft('Un seul envoi');
  const pending = h.c.submit(); await h.c.submit(); expect(h.send).toHaveBeenCalledTimes(1);
  h.c.setDraft('Nouveau brouillon'); socket.emissions.at(-1)!.ack({ ok: false, ...socketError('CONFLICT') }); await pending;
  expect(h.c.getSnapshot().draft).toBe('Nouveau brouillon'); expect(h.c.getSnapshot().rows[0]!.status).toBe('failed');
  await h.c.retrySend(h.send.mock.calls[0]![0].clientMessageId); expect(h.send).toHaveBeenCalledTimes(1);
});
it('normalizes quotas and forbids retries before the server deadline', async () => {
  const h = await setup(); const socket = await h.connect(); h.c.setDraft('Quota'); const pending = h.c.submit();
  socket.emissions.at(-1)!.ack({ ok: false, ...socketError('RATE_LIMITED'), retryAfterSeconds: 5 }); await pending;
  expect(h.c.getSnapshot().retryAt).toBe(CLOCK + 5000);
  await h.c.retrySend(h.send.mock.calls[0]![0].clientMessageId); expect(h.send).toHaveBeenCalledTimes(1);
});
it('rejects missing sequence numbers, malformed responses and conflicting canonical data without advancing over a hole', async () => {
  const h = await setup([message(1)]); const socket = await h.connect();
  h.load.mockResolvedValueOnce({ items: [message(3)], nextCursor: null }); await h.c.recover();
  expect(h.c.getSnapshot().contiguousSeq).toBe(1); expect(h.c.getSnapshot().error?.kind).toBe('invalid_response');
  socket.fire('message:created', message(1, { body: 'Conflicting body' }));
  expect(h.c.getSnapshot().messages).toEqual([message(1)]);
  h.load.mockResolvedValueOnce({ items: [{ wrong: true }], nextCursor: null } as never); await h.c.recover();
  expect(h.c.getSnapshot().error?.kind).toBe('invalid_response');
});
it('rejects cyclic cursors and allows an explicit retry from the confirmed prefix', async () => {
  const h = await setup(); await h.connect(); h.server.push(message(1), message(2));
  h.load.mockResolvedValueOnce({ items: [message(1)], nextCursor: 'cycle' }).mockResolvedValueOnce({ items: [message(2)], nextCursor: 'cycle' });
  await h.c.recover(); expect(h.c.getSnapshot().error?.kind).toBe('invalid_response');
  await h.c.recover(); expect(h.load.mock.calls.at(-1)![0]).toEqual({ afterSeq: 2, limit: 20 });
  expect(h.c.getSnapshot().messages).toEqual(h.server);
});
it('clears private messages after participation is refused on rejoin', async () => {
  const h = await setup([message(1)]); await h.connect();
  h.sockets[0]!.fire('disconnect', 'transport close'); await jest.advanceTimersByTimeAsync(1000);
  const socket = h.sockets[1]!; socket.fire('connect'); socket.emissions[0]!.ack({ ok: false, ...socketError('NOT_FOUND') });
  await until(() => h.c.getSnapshot().accessDenied); expect(h.c.getSnapshot().messages).toEqual([]);
  expect(h.c.getSnapshot().synchronized).toBe(false);
});
it('clears A on account B login and ignores an old page, event and ack', async () => {
  const h = await setup([message(1)]); const socket = await h.connect();
  const old = deferred<Page<MessageDto>>(); h.load.mockReturnValueOnce(old.promise); const read = h.c.recover();
  h.c.setDraft('Privé A'); const send = h.c.submit(); const outgoing = socket.emissions.at(-1)!;
  const canonical = h.persist(outgoing.payload); await h.f.service.login(LOGIN_B);
  old.resolve({ items: [canonical], nextCursor: null }); outgoing.ack({ ok: true, data: canonical });
  socket.fire('message:created', canonical); await read; await send;
  expect(h.c.getSnapshot().messages).toEqual([]); expect(h.c.getSnapshot().draft).toBe(''); expect(h.c.getSnapshot().rows).toEqual([]);
});
it('aborts obsolete reads on blur and shares focus leases without an old cleanup stopping the current screen', async () => {
  const h = await setup(); const current = h.c.acquireFocus(); h.focus();
  const page = deferred<Page<MessageDto>>(); h.load.mockReturnValueOnce(page.promise); const read = h.c.recover();
  const signal = h.load.mock.calls.at(-1)![1]; current(); expect(signal.aborted).toBe(true);
  page.resolve({ items: [message(1)], nextCursor: null }); await read; expect(h.c.getSnapshot().messages).toEqual([]);
});
it('does not leak an event for another conversation into this history', async () => {
  const h = await setup(); const socket = await h.connect();
  socket.fire('message:created', message(1, { conversationId: uuid(999) })); expect(h.c.getSnapshot().rows).toEqual([]);
});

it('reconciles a late canonical acknowledgement after timeout without claiming success early', async () => {
  const h = await setup(); const socket = await h.connect(); h.c.setDraft('Accusé tardif'); const pending = h.c.submit();
  const outgoing = socket.emissions.at(-1)!; const canonical = h.persist(outgoing.payload);
  expect(h.c.getSnapshot().rows[0]!.status).toBe('pending');
  await jest.advanceTimersByTimeAsync(10000); await pending;
  expect(h.c.getSnapshot().rows[0]!.status).toBe('failed');
  outgoing.ack({ ok: true, data: canonical });
  expect(h.c.getSnapshot().rows).toHaveLength(1); expect(h.c.getSnapshot().messages).toEqual(h.server);
});
it('rejects forged sender data in acknowledgements without confirming the pending send', async () => {
  const h = await setup(); const socket = await h.connect(); h.c.setDraft('Expéditeur issu de session'); const pending = h.c.submit();
  const outgoing = socket.emissions.at(-1)!;
  outgoing.ack({ ok: true, data: message(1, { ...outgoing.payload, senderId: USER_B.id }) }); await pending;
  expect(h.c.getSnapshot().messages).toEqual([]); expect(h.c.getSnapshot().rows[0]!.error?.kind).toBe('invalid_response');
});
it('accepts an event arriving while the join acknowledgement is pending, then verifies catch-up', async () => {
  const h = await setup(); const socket = h.sockets[0]!; socket.fire('connect');
  h.server.push(message(1)); socket.fire('message:created', message(1));
  expect(h.c.getSnapshot().contiguousSeq).toBe(1); expect(h.c.getSnapshot().synchronized).toBe(false);
  socket.emissions[0]!.ack({ ok: true, data: { conversationId: ID, lastMessageSeq: 1 } });
  await until(() => h.c.getSnapshot().synchronized); expect(h.c.getSnapshot().messages).toEqual(h.server);
});
it('clears data on a REST participation refusal during catch-up and ignores a later event', async () => {
  const h = await setup([message(1)]); const socket = await h.connect(); h.c.setDraft('Privé'); h.forbid();
  await h.c.recover(); socket.fire('message:created', message(2));
  expect(h.c.getSnapshot()).toMatchObject({ accessDenied: true, contiguousSeq: 0, draft: '', messages: [], rows: [] });
});

it('retains the confirmed prefix after a pagination failure and restarts there on explicit retry', async () => {
  const h = await setup([message(1)]); await h.connect(); h.server.push(message(2), message(3), message(4), message(5));
  h.load.mockImplementationOnce(h.list).mockRejectedValueOnce(new ApiError('network'));
  await h.c.recover(); expect(h.c.getSnapshot().contiguousSeq).toBe(3); expect(h.c.getSnapshot().synchronized).toBe(false);
  expect(h.c.getSnapshot().error?.kind).toBe('network');
  await h.c.recover(); expect(h.load.mock.calls.at(-1)![0]).toEqual({ afterSeq: 3, limit: 20 });
  expect(h.c.getSnapshot().messages).toEqual(h.server); expect(h.c.getSnapshot().synchronized).toBe(true);
});
it('ignores an obsolete REST page when a newly authorized join starts a new recovery', async () => {
  const h = await setup([message(1)]); await h.connect();
  const stale = deferred<Page<MessageDto>>(); h.load.mockReturnValueOnce(stale.promise); const old = h.c.recover();
  const oldSignal = h.load.mock.calls.at(-1)![1]; h.server.push(message(2)); await h.reconnect();
  expect(oldSignal.aborted).toBe(true); expect(h.c.getSnapshot().messages).toEqual(h.server);
  stale.resolve({ items: [message(2, { body: 'Obsolete and wrong' })], nextCursor: null }); await old;
  expect(h.c.getSnapshot().messages).toEqual(h.server); expect(h.c.getSnapshot().error).toBeNull();
});

it('aborts history in background and fetches missing messages only after a fresh foreground join', async () => {
  const h = await setup([message(1)]); await h.connect();
  const old = deferred<Page<MessageDto>>(); h.load.mockReturnValueOnce(old.promise); const reading = h.c.recover();
  const signal = h.load.mock.calls.at(-1)![1]; h.manager.setForeground(false); expect(signal.aborted).toBe(true);
  const before = h.load.mock.calls.length; await h.c.recover(); expect(h.load).toHaveBeenCalledTimes(before);
  h.server.push(message(2)); h.manager.setForeground(true); await until(() => h.sockets.length === 2);
  expect(h.load).toHaveBeenCalledTimes(before); await h.connect();
  old.resolve({ items: [message(2, { body: 'Ancien contenu' })], nextCursor: null }); await reading;
  expect(h.c.getSnapshot().messages).toEqual(h.server); expect(h.c.getSnapshot().synchronized).toBe(true);
});
