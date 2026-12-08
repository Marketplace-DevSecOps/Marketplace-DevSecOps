import { asError, createRealtimeManager, type RealtimeManager } from '../services/realtime/realtimeManager';
import type { RequestCredential } from '../services/sessionTypes';
import type { ApiConfig } from '../services/config';
import { CLOCK, deferred, dto, fixture, LOGIN_A, LOGIN_B, until, USER_A } from './helpers/sessionFixture';
import { FakeSocket, socketError } from './helpers/fakeSocket';

const A = '55555555-5555-4555-8555-555555555555';
const B = '55555555-5555-4555-8555-555555555556';
const C = '55555555-5555-4555-8555-555555555557';
const config: ApiConfig = { mode: 'real', baseURL: 'https://api.example.invalid/api/v1', timeoutMs: 1000 };
const releases: (() => void)[] = [];
beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(CLOCK); });
afterEach(() => { releases.splice(0).forEach((release) => release()); jest.useRealTimers(); });
it('normalizes every realtime rejection reason to an Error', () => {
  const existing = new Error('existing');
  expect(asError(existing)).toBe(existing);
  expect(asError('transport failed')).toEqual(new Error('transport failed'));
  expect(asError({ code: 'NETWORK' })).toEqual(new Error('Realtime operation failed'));
});
async function setup(authenticated = true, options = config) {
  const f = fixture(); if (authenticated) await f.service.login(LOGIN_A);
  const sockets: FakeSocket[] = [];
  const createSocket = jest.fn((_origin: string, _accessToken: string) => { const socket = new FakeSocket(); sockets.push(socket); return socket; });
  const manager = createRealtimeManager({ session: f.service, configuration: () => options, createSocket });
  const acquire = () => { const release = manager.acquire(); releases.push(release); return release; };
  acquire();
  if (authenticated && options.mode === 'real') await until(() => sockets.length === 1);
  return { f, manager, createSocket, sockets, acquire };
}
async function online(manager: RealtimeManager, socket: FakeSocket, id = A) {
  const release = manager.watchConversation(id); socket.fire('connect');
  await until(() => socket.emissions.length === 1); socket.accept(0);
  await until(() => manager.getSnapshot().joinedConversationId === id);
  return release;
}
it('shares a connection across owners and cleans every listener on repeated final unmounts', async () => {
  const { manager, sockets, acquire } = await setup();
  const extra = acquire(); expect(sockets).toHaveLength(1); extra(); expect(sockets[0]!.close).not.toHaveBeenCalled();
  for (let i = 0; i < 3; i++) {
    releases.splice(0).forEach((release) => release());
    expect(sockets.at(-1)!.listenerCount()).toBe(0); expect(sockets.at(-1)!.close).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
    acquire(); await until(() => sockets.length === i + 2);
    expect(sockets.at(-1)!.listenerCount()).toBe(4);
  }
  expect(manager.getSnapshot().historySynchronized).toBe(false);
});
it('does not connect before a validated session and never puts credentials in public state', async () => {
  const { f, createSocket, manager } = await setup(false);
  await f.service.restore(); expect(createSocket).not.toHaveBeenCalled();
  await f.service.login(LOGIN_A); await until(() => createSocket.mock.calls.length === 1);
  expect(createSocket.mock.calls[0]![0]).toBe('https://api.example.invalid');
  expect(createSocket.mock.calls[0]![1]).toBe(dto().accessToken);
  expect(JSON.stringify(manager.getSnapshot())).not.toContain(dto().accessToken);
});
it('serializes rapid navigation and leaves an obsolete acknowledged room before joining the latest', async () => {
  const { manager, sockets } = await setup(); const socket = sockets[0]!;
  const leaveA = manager.watchConversation(A); socket.fire('connect');
  const leaveB = manager.watchConversation(B); manager.watchConversation(C); leaveB(); leaveA();
  socket.accept(0); await until(() => socket.emissions.length === 2);
  expect(socket.emissions[1]).toMatchObject({ event: 'conversation:leave', payload: { conversationId: A } });
  expect(manager.getSnapshot().joinedConversationId).toBeNull();
  socket.accept(1); await until(() => socket.emissions.length === 3);
  expect(socket.emissions[2]).toMatchObject({ event: 'conversation:join', payload: { conversationId: C } });
  socket.accept(2); await until(() => manager.getSnapshot().joinedConversationId === C);
  expect(socket.emissions.some((event) => event.payload.conversationId === B)).toBe(false);
});
it('leaves on focus cleanup and rejects malformed identifiers without emitting a room name', async () => {
  const { manager, sockets } = await setup(); const socket = sockets[0]!;
  manager.watchConversation('conversation:' + A); expect(socket.emissions).toHaveLength(0);
  const leave = await online(manager, socket); leave(); await until(() => socket.emissions.length === 2);
  expect(socket.emissions[1]!.payload).toEqual({ conversationId: A }); socket.accept(1);
  await until(() => manager.getSnapshot().joinedConversationId === null);
});
it('rejoins after reconnecting without declaring that history has been recovered', async () => {
  const { manager, sockets } = await setup(); await online(manager, sockets[0]!);
  sockets[0]!.fire('disconnect', 'transport close');
  expect(manager.getSnapshot()).toMatchObject({ status: 'offline', joinedConversationId: null, historySynchronized: false });
  await jest.advanceTimersByTimeAsync(1000); expect(sockets).toHaveLength(2);
  sockets[1]!.fire('connect'); expect(sockets[1]!.emissions[0]!.payload).toEqual({ conversationId: A });
  sockets[1]!.accept(0); await until(() => manager.getSnapshot().joinedConversationId === A);
  expect(manager.getSnapshot().historySynchronized).toBe(false);
});
it('rotates by closing the old socket and performing a fresh handshake and join', async () => {
  const { f, manager, createSocket, sockets } = await setup(); await online(manager, sockets[0]!);
  const pending = deferred<ReturnType<typeof dto>>(); f.auth.refresh.mockReturnValueOnce(pending.promise);
  const refresh = f.service.refresh();
  expect(sockets[0]!.close).toHaveBeenCalledTimes(1); expect(manager.getSnapshot().joinedConversationId).toBeNull();
  pending.resolve(dto(USER_A, 2)); await refresh; await until(() => sockets.length === 2);
  expect(createSocket.mock.calls[1]![1]).toBe(dto(USER_A, 2).accessToken);
  sockets[1]!.fire('connect'); expect(sockets[1]!.emissions[0]!.payload).toEqual({ conversationId: A });
  expect(manager.getSnapshot().joinedConversationId).toBeNull();
});
it('expires access in memory, shares one renewal with REST authorization and resumes with the rotated proof', async () => {
  const { f, manager, sockets } = await setup(); sockets[0]!.fire('connect');
  const pending = deferred<ReturnType<typeof dto>>(); f.auth.refresh.mockReturnValueOnce(pending.promise);
  f.advance(600000); await jest.advanceTimersByTimeAsync(600000);
  expect(sockets[0]!.close).toHaveBeenCalledTimes(1); expect(f.auth.refresh).toHaveBeenCalledTimes(1);
  const read = f.service.authorize(f.service.scope());
  const next = { ...dto(USER_A, 2), accessTokenExpiresAt: new Date(CLOCK + 1200000).toISOString() };
  pending.resolve(next); await read; await until(() => sockets.length === 2);
  expect(f.auth.refresh).toHaveBeenCalledTimes(1); expect(manager.getSnapshot().status).toBe('connecting');
});
it.each(['handshake', 'operation', 'disconnect'] as const)('stops after a server revocation reported by %s, without refreshing in a loop', async (where) => {
  const { f, manager, sockets } = await setup(); const socket = sockets[0]!;
  if (where === 'handshake') socket.fire('connect_error', { data: socketError() });
  else if (where === 'disconnect') socket.fire('disconnect', 'io server disconnect');
  else { manager.watchConversation(A); socket.fire('connect'); socket.emissions[0]!.ack({ ok: false, ...socketError() }); }
  await until(() => f.service.getSnapshot().user === null);
  expect(manager.getSnapshot()).toMatchObject({ desiredConversationId: null, joinedConversationId: null, status: 'offline' });
  expect(socket.close).toHaveBeenCalledTimes(1); expect(socket.listenerCount()).toBe(0);
  await jest.advanceTimersByTimeAsync(30000);
  expect(sockets).toHaveLength(1); expect(f.auth.refresh).not.toHaveBeenCalled();
});
it('does not treat an earlier join as permanent authorization after a token rotation', async () => {
  const { f, manager, sockets } = await setup(); await online(manager, sockets[0]!);
  await f.service.refresh(); await until(() => sockets.length === 2); sockets[1]!.fire('connect');
  sockets[1]!.emissions[0]!.ack({ ok: false, ...socketError('NOT_FOUND') });
  await until(() => manager.getSnapshot().status === 'error');
  expect(manager.getSnapshot().joinedConversationId).toBeNull(); expect(sockets[1]!.close).toHaveBeenCalledTimes(1);
  expect(f.service.getSnapshot().user).not.toBeNull();
});
it('drops all private intent on an offline logout and ignores late handlers and acknowledgments', async () => {
  const { f, manager, sockets } = await setup(); const socket = sockets[0]!; manager.watchConversation(A); socket.fire('connect');
  const staleConnect = [...socket.listeners.get('connect')!][0]!;
  f.auth.logout.mockRejectedValueOnce(new Error('offline'));
  const result = await f.service.logout(); expect(result.revocation).toBe('unconfirmed');
  socket.accept(0); staleConnect();
  expect(manager.getSnapshot()).toMatchObject({ desiredConversationId: null, joinedConversationId: null, status: 'offline' });
  expect(socket.listenerCount()).toBe(0); expect(jest.getTimerCount()).toBe(0);
});
it('cannot apply an old account authorization or focus cleanup to account B', async () => {
  const f = fixture(); await f.service.login(LOGIN_A);
  const credential = await f.service.authorize(f.service.scope()); const old = deferred<RequestCredential>();
  jest.spyOn(f.service, 'authorize').mockReturnValueOnce(old.promise);
  const sockets: FakeSocket[] = [];
  const manager = createRealtimeManager({ session: f.service, configuration: () => config,
    createSocket: () => { const socket = new FakeSocket(); sockets.push(socket); return socket; } });
  releases.push(manager.acquire()); const oldFocus = manager.watchConversation(A);
  await f.service.login(LOGIN_B); await until(() => sockets.length === 1);
  const focusB = manager.watchConversation(B); oldFocus(); old.resolve(credential); await Promise.resolve();
  sockets[0]!.fire('connect'); expect(sockets[0]!.emissions[0]!.payload).toEqual({ conversationId: B });
  expect(manager.getSnapshot().desiredConversationId).toBe(B); focusB();
});
it('pauses transport and timers in the background, then handshakes and rejoins on foreground', async () => {
  const { manager, sockets } = await setup(); await online(manager, sockets[0]!);
  manager.setForeground(false); expect(sockets[0]!.close).toHaveBeenCalledTimes(1); expect(jest.getTimerCount()).toBe(0);
  await jest.advanceTimersByTimeAsync(10000); expect(sockets).toHaveLength(1);
  manager.setForeground(true); await until(() => sockets.length === 2); sockets[1]!.fire('connect');
  expect(sockets[1]!.emissions[0]!.payload).toEqual({ conversationId: A });
});
it('limits network reconnects and strips raw transport errors from visible state', async () => {
  const { manager, sockets } = await setup();
  for (let i = 0; i < 3; i++) {
    sockets[i]!.fire('connect_error', new Error('private token or stack'));
    if (i < 2) await jest.advanceTimersByTimeAsync(1000 * 2 ** i);
  }
  await jest.advanceTimersByTimeAsync(30000); expect(sockets).toHaveLength(3);
  expect(JSON.stringify(manager.getSnapshot())).not.toContain('private token'); expect(jest.getTimerCount()).toBe(0);
  manager.retry(); await until(() => sockets.length === 4);
});
it('waits for an explicit action after a normalized quota and respects its deadline', async () => {
  const { manager, sockets } = await setup();
  sockets[0]!.fire('connect_error', { data: { ...socketError('RATE_LIMITED'), retryAfterSeconds: 5 } });
  expect(manager.getSnapshot().error).toMatchObject({ kind: 'rate_limited', retryAt: CLOCK + 5000 });
  manager.retry(); await jest.advanceTimersByTimeAsync(5000); expect(sockets).toHaveLength(1);
  manager.retry(); await until(() => sockets.length === 2);
});
it.each(['timeout', 'malformed'] as const)('closes uncertain rooms after a %s ack instead of keeping an unauthorized subscription', async (problem) => {
  const { manager, sockets } = await setup(); const socket = sockets[0]!; manager.watchConversation(A); socket.fire('connect');
  if (problem === 'timeout') await jest.advanceTimersByTimeAsync(10000);
  else socket.emissions[0]!.ack({ ok: true, data: { conversationId: B, lastMessageSeq: 5 } });
  await until(() => manager.getSnapshot().status === 'error');
  expect(socket.close).toHaveBeenCalledTimes(1); expect(manager.getSnapshot().joinedConversationId).toBeNull();
  socket.accept(0); expect(manager.getSnapshot().joinedConversationId).toBeNull();
});
it('does not pretend a mock REST service provides a connected realtime server', async () => {
  const { manager, createSocket } = await setup(true, { ...config, mode: 'mock' });
  expect(manager.getSnapshot()).toMatchObject({ status: 'offline', reason: 'mock', historySynchronized: false });
  expect(createSocket).not.toHaveBeenCalled();
});
it('closes on failed SecureStore rotation without reconnecting with the old credential', async () => {
  const { f, manager, sockets } = await setup(); await online(manager, sockets[0]!);
  f.store.write.mockRejectedValueOnce(new Error('storage inaccessible'));
  await expect(f.service.refresh()).rejects.toThrow();
  expect(sockets[0]!.close).toHaveBeenCalledTimes(1);
  expect(manager.getSnapshot()).toMatchObject({ status: 'offline', desiredConversationId: null, joinedConversationId: null });
  expect(f.service.getSnapshot().user).toBeNull();
  await jest.advanceTimersByTimeAsync(30000); expect(sockets).toHaveLength(1);
});
it('ignores a credential read that completes after the final owner unmounts', async () => {
  const f = fixture(); await f.service.login(LOGIN_A);
  const credential = await f.service.authorize(f.service.scope()); const pending = deferred<RequestCredential>();
  jest.spyOn(f.service, 'authorize').mockReturnValueOnce(pending.promise);
  const createSocket = jest.fn(() => new FakeSocket());
  const manager = createRealtimeManager({ session: f.service, configuration: () => config, createSocket });
  const release = manager.acquire(); release();
  pending.resolve(credential); await pending.promise; await Promise.resolve();
  expect(createSocket).not.toHaveBeenCalled(); expect(manager.getSnapshot().active).toBe(false);
});
it('bounds a stalled namespace handshake even when the underlying transport stays open', async () => {
  const { manager, sockets } = await setup();
  await jest.advanceTimersByTimeAsync(10000);
  expect(sockets[0]!.close).toHaveBeenCalledTimes(1);
  expect(manager.getSnapshot().error?.kind).toBe('timeout');
  await jest.advanceTimersByTimeAsync(1000); expect(sockets).toHaveLength(2);
});
it('does not reset its automatic attempt budget after brief successful connections', async () => {
  const { sockets } = await setup();
  for (let i = 0; i < 3; i++) {
    sockets[i]!.fire('connect'); sockets[i]!.fire('disconnect', 'transport close');
    if (i < 2) await jest.advanceTimersByTimeAsync(1000 * 2 ** i);
  }
  await jest.advanceTimersByTimeAsync(30000); expect(sockets).toHaveLength(3);
  expect(jest.getTimerCount()).toBe(0);
});

it('adds bounded jitter to progressive reconnect waits without bypassing a valid session', async () => {
  jest.spyOn(Math, 'random').mockReturnValue(0);
  const { sockets } = await setup(); sockets[0]!.fire('connect_error', new Error('offline'));
  await jest.advanceTimersByTimeAsync(499); expect(sockets).toHaveLength(1);
  await jest.advanceTimersByTimeAsync(1); expect(sockets).toHaveLength(2);
  sockets[1]!.fire('connect_error', new Error('offline'));
  await jest.advanceTimersByTimeAsync(999); expect(sockets).toHaveLength(2);
  await jest.advanceTimersByTimeAsync(1); expect(sockets).toHaveLength(3);
  sockets[2]!.fire('connect_error', new Error('offline'));
  await jest.advanceTimersByTimeAsync(60000); expect(sockets).toHaveLength(3);
});
