import { createSessionController } from '../services/sessionController';
import { SecureStorageError } from '../services/secureStorage';
import { CLOCK, deferred, dto, fixture, LOGIN_A, LOGIN_B, USER_B, until } from './helpers/sessionFixture';

beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(CLOCK); });
afterEach(() => jest.useRealTimers());
it('ends restoration visibly when native reading stalls, without granting a private session', async () => {
  const f = fixture(); f.store.read.mockImplementation(() => new Promise(() => undefined));
  const service = createSessionController({ auth: f.auth, store: f.store, source: 'mock', now: () => CLOCK, storageTimeoutMs: 1000 });
  const restoring = service.restore(); await until(() => f.store.read.mock.calls.length === 1);
  await jest.advanceTimersByTimeAsync(1000); expect(service.getSnapshot()).toMatchObject({ status: 'error', user: null, notice: { reason: 'storage' } });
  await jest.advanceTimersByTimeAsync(1000); await restoring;
  expect(f.auth.refresh).not.toHaveBeenCalled(); expect(service.getSnapshot().user).toBeNull(); expect(jest.getTimerCount()).toBe(0);
});
it('bounds logout with a stalled deletion, masks private data immediately and reports unconfirmed erasure', async () => {
  const f = fixture(); const service = createSessionController({ auth: f.auth, store: f.store, source: 'mock', now: () => CLOCK, storageTimeoutMs: 1000 });
  await service.login(LOGIN_A); f.store.clear.mockImplementationOnce(() => new Promise(() => undefined));
  const logout = service.logout(); expect(service.getSnapshot().user).toBeNull();
  await jest.advanceTimersByTimeAsync(1000);
  expect(await logout).toMatchObject({ storageCleared: false }); expect(service.getSnapshot().notice?.logout?.storageCleared).toBe(false);
});
it('keeps native I/O serialized after timeout so an old write cannot restore A after logout or overwrite B', async () => {
  const f = fixture(); const writing = deferred<void>(); let stored: string | null = null; let first = true;
  const store = { read: jest.fn(async () => stored), clear: jest.fn(async () => { stored = null; }),
    write: jest.fn(async (value: string) => { if (first) { first = false; await writing.promise; } stored = value; }) };
  const service = createSessionController({ auth: f.auth, store, source: 'mock', now: () => CLOCK, storageTimeoutMs: 1000 });
  const login = service.login(LOGIN_A).catch(error => error);
  await until(() => store.write.mock.calls.length === 1); await jest.advanceTimersByTimeAsync(1000);
  expect(service.getSnapshot().user).toBeNull(); const logout = service.logout();
  await jest.advanceTimersByTimeAsync(1000); expect(await login).toBeInstanceOf(SecureStorageError);
  expect((await logout).storageCleared).toBe(false);
  writing.resolve(); await until(() => stored === null && store.clear.mock.calls.length >= 3);
  await service.login(LOGIN_B); expect(service.getSnapshot().user).toEqual(USER_B); expect(stored).toBe(dto(USER_B).refreshToken);
  expect(jest.getTimerCount()).toBe(0);
});

it('simulates a cold relaunch: no private identity before the saved refresh is validated and rotated', async () => {
  const f = fixture(); await f.service.login(LOGIN_A);
  const response = deferred<ReturnType<typeof dto>>(); f.auth.refresh.mockReturnValueOnce(response.promise);
  const relaunched = createSessionController({ auth: f.auth, store: f.store, source: 'mock', now: () => CLOCK, storageTimeoutMs: 1000 });
  expect(relaunched.getSnapshot()).toMatchObject({ status: 'restoring', user: null });
  const restore = relaunched.restore(); await until(() => f.auth.refresh.mock.calls.length === 1);
  expect(relaunched.getSnapshot().user).toBeNull(); response.resolve(dto(undefined, 2)); await restore;
  expect(relaunched.getSnapshot().status).toBe('authenticated'); expect(f.stored()).toBe(dto(undefined, 2).refreshToken);
  expect(JSON.stringify(relaunched.getSnapshot())).not.toContain('test-access'); expect(jest.getTimerCount()).toBe(0);
});

it('rejects a late native read on resume before the JavaScript timeout callback runs', async () => {
  const f = fixture(); const read = deferred<string | null>(); f.store.read.mockReturnValueOnce(read.promise);
  const service = createSessionController({ auth: f.auth, store: f.store, source: 'mock', now: () => CLOCK, storageTimeoutMs: 1000 });
  const restoring = service.restore(); await until(() => f.store.read.mock.calls.length === 1);
  jest.setSystemTime(CLOCK + 1001); read.resolve('old-proof'); await restoring;
  expect(f.auth.refresh).not.toHaveBeenCalled(); expect(service.getSnapshot().user).toBeNull(); expect(service.getSnapshot().notice?.reason).toBe('storage');
});
