import type { MobileSessionDto } from '../schemas/api';
import { ApiError } from '../services/errors';
import { SecureStorageError } from '../services/secureStorage';
import { CLOCK, dto, deferred, fixture, LOGIN_A, LOGIN_B, USER_A, USER_B, until } from './helpers/sessionFixture';

it('restores only after a server response and successful rotation persistence; deduplicates startup', async () => {
  const f = fixture();
  const response = deferred<MobileSessionDto>();
  const write = deferred<void>();
  f.seed('stored-refresh');
  f.auth.refresh.mockReturnValue(response.promise);
  f.store.write.mockImplementation(async () => write.promise);
  const first = f.service.restore();
  const second = f.service.restore();
  expect(first).toBe(second);
  await until(() => f.auth.refresh.mock.calls.length === 1);
  expect(f.service.getSnapshot().user).toBeNull();
  response.resolve(dto(USER_A, 2));
  await until(() => f.store.write.mock.calls.length === 1);
  expect(f.service.getSnapshot().status).toBe('restoring');
  write.resolve();
  await first;
  expect(f.service.getSnapshot()).toMatchObject({ status: 'authenticated', user: USER_A });
  expect(JSON.stringify(f.service.getSnapshot())).not.toContain('test-access');
  expect(JSON.stringify(f.service.getSnapshot())).not.toContain('test-refresh');
});

it('does not contact auth when there is no stored proof', async () => {
  const f = fixture();
  await f.service.restore();
  expect(f.service.getSnapshot().status).toBe('anonymous');
  expect(f.auth.refresh).not.toHaveBeenCalled();
});

it('coalesces concurrent refreshes and rejects a late 401 for an older token without a second refresh', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  const old = await f.service.authorize(f.service.scope());
  const response = deferred<MobileSessionDto>();
  f.auth.refresh.mockReturnValueOnce(response.promise);
  const first = f.service.refresh();
  const second = f.service.refresh();
  expect(first).toBe(second);
  response.resolve(dto(USER_A, 2));
  await Promise.all([first, second]);
  expect(f.auth.refresh).toHaveBeenCalledTimes(1);
  expect((await f.service.renew(old)).accessToken).toBe(dto(USER_A, 2).accessToken);
  expect(f.auth.refresh).toHaveBeenCalledTimes(1);
  expect(f.stored()).toBe(dto(USER_A, 2).refreshToken);
});

it('refreshes an expired access token before it can be used by a private request', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  f.advance(600_001);
  f.auth.refresh.mockResolvedValueOnce({ ...dto(USER_A, 2), accessTokenExpiresAt: new Date(CLOCK + 1200_000).toISOString() });
  const credential = await f.service.authorize(f.service.scope());
  expect(credential.accessToken).toBe(dto(USER_A, 2).accessToken);
  expect(f.auth.refresh).toHaveBeenCalledTimes(1);
});

it('refuses expired refresh tokens without replaying them', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  f.advance(8 * 86400_000);
  await expect(f.service.refresh()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
  expect(f.auth.refresh).not.toHaveBeenCalled();
  expect(f.service.getSnapshot().user).toBeNull();
  expect(f.stored()).toBeNull();
});

it('handles a revoked or refused stored token and never retries refresh', async () => {
  const f = fixture();
  f.seed('refused-refresh');
  f.auth.refresh.mockRejectedValue(new ApiError('unauthorized'));
  await f.service.restore();
  expect(f.service.getSnapshot()).toMatchObject({ status: 'anonymous', user: null, notice: { reason: 'invalid' } });
  expect(f.stored()).toBeNull();
  expect(f.auth.refresh).toHaveBeenCalledTimes(1);
});

it('reports inaccessible storage without exposing private data', async () => {
  const f = fixture();
  f.store.read.mockRejectedValue(new Error('native secret must not escape'));
  f.store.clear.mockRejectedValue(new Error('native failure'));
  await f.service.restore();
  expect(f.service.getSnapshot()).toMatchObject({ status: 'error', user: null, notice: { reason: 'storage' } });
  expect(JSON.stringify(f.service.getSnapshot())).not.toContain('secret');
  expect(f.auth.refresh).not.toHaveBeenCalled();
});

it('does not open private access when persistence fails, and attempts revocation of the newly issued proof', async () => {
  const f = fixture();
  f.store.write.mockRejectedValue(new Error('native write failed'));
  f.auth.logout.mockRejectedValue(new ApiError('network'));
  await expect(f.service.login(LOGIN_A)).rejects.toBeInstanceOf(SecureStorageError);
  expect(f.service.getSnapshot().user).toBeNull();
  expect(f.auth.logout).toHaveBeenCalledWith({ refreshToken: dto().refreshToken });
  expect(f.service.getSnapshot().notice?.logout).toMatchObject({ revocation: 'unconfirmed', source: 'mock' });
});

it('closes private views immediately on offline logout and reports unconfirmed server revocation', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  const privateCache = new Map([['messages', 'private fictitious draft']]);
  const cleanup = jest.fn(() => privateCache.clear());
  f.service.registerPrivateCleanup(cleanup);
  const scope = f.service.scope();
  const response = deferred<undefined>();
  f.auth.logout.mockReturnValueOnce(response.promise);
  const logout = f.service.logout();
  expect(f.service.getSnapshot().user).toBeNull();
  expect(privateCache.size).toBe(0);
  expect(scope.signal.aborted).toBe(true);
  response.reject(new ApiError('network'));
  await expect(logout).resolves.toMatchObject({ storageCleared: true, revocation: 'unconfirmed' });
  expect(f.stored()).toBeNull();
  await f.service.restore();
  expect(f.auth.refresh).not.toHaveBeenCalled();
});

it('labels mock acknowledgments as simulated rather than real server validation', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  await expect(f.service.logout()).resolves.toMatchObject({ source: 'mock', revocation: 'simulated' });
});

it('ignores a late login A response after logout and login B', async () => {
  const f = fixture();
  const response = deferred<MobileSessionDto>();
  f.auth.login.mockReturnValueOnce(response.promise);
  const first = f.service.login(LOGIN_A);
  const refusal = expect(first).rejects.toMatchObject({ code: 'SESSION_CHANGED' });
  await until(() => f.auth.login.mock.calls.length === 1);
  await f.service.logout();
  await f.service.login(LOGIN_B);
  response.resolve(dto(USER_A));
  await refusal;
  expect(f.stored()).toBe(dto(USER_B).refreshToken);
  expect(f.service.getSnapshot().user).toEqual(USER_B);
  expect(f.auth.logout).toHaveBeenCalledWith({ refreshToken: dto(USER_A).refreshToken });
});

it('does not let a stale restoration block or replace account B', async () => {
  const f = fixture();
  f.seed('stored-A');
  const response = deferred<MobileSessionDto>();
  f.auth.refresh.mockReturnValueOnce(response.promise);
  const restoring = f.service.restore();
  await until(() => f.auth.refresh.mock.calls.length === 1);
  await f.service.logout();
  await f.service.login(LOGIN_B);
  const credential = await f.service.authorize(f.service.scope());
  expect(credential.accessToken).toBe(dto(USER_B).accessToken);
  response.resolve(dto(USER_A, 2));
  await restoring;
  expect(f.stored()).toBe(dto(USER_B).refreshToken);
  expect(f.service.getSnapshot().user).toEqual(USER_B);
});

it('reports failed revocation of a late login proof without changing the new account', async () => {
  const f = fixture();
  const response = deferred<MobileSessionDto>();
  f.auth.login.mockReturnValueOnce(response.promise);
  const login = f.service.login(LOGIN_A);
  const refusal = expect(login).rejects.toMatchObject({ code: 'SESSION_CHANGED' });
  await until(() => f.auth.login.mock.calls.length === 1);
  await f.service.logout();
  await f.service.login(LOGIN_B);
  f.auth.logout.mockRejectedValueOnce(new ApiError('network'));
  response.resolve(dto(USER_A));
  await refusal;
  expect(f.service.getSnapshot()).toMatchObject({
    status: 'authenticated', user: USER_B, notice: { reason: 'previous_session' },
  });
  expect(f.stored()).toBe(dto(USER_B).refreshToken);
});

it('does not clear B when an old refresh fails', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  const response = deferred<MobileSessionDto>();
  f.auth.refresh.mockReturnValueOnce(response.promise);
  const refresh = f.service.refresh();
  const refusal = expect(refresh).rejects.toBeInstanceOf(ApiError);
  await f.service.login(LOGIN_B);
  response.reject(new ApiError('unauthorized'));
  await refusal;
  expect(f.stored()).toBe(dto(USER_B).refreshToken);
  expect(f.service.getSnapshot().user).toEqual(USER_B);
});

it('closes private access before waiting for revocation after a failed rotation write', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  const cache = new Map([['A', 'private']]);
  f.service.registerPrivateCleanup(() => cache.clear());
  f.store.write.mockRejectedValueOnce(new Error('native write failed'));
  const revoking = deferred<undefined>();
  f.auth.logout.mockReturnValueOnce(revoking.promise);
  const refresh = f.service.refresh();
  const refusal = expect(refresh).rejects.toBeInstanceOf(SecureStorageError);
  await until(() => f.auth.logout.mock.calls.length === 1);
  expect(f.service.getSnapshot().user).toBeNull();
  expect(cache.size).toBe(0);
  revoking.reject(new ApiError('network'));
  await refusal;
  expect(f.stored()).toBeNull();
});

it('isolates failing observers, runs all cleanups and refuses account switching if a cleanup fails', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  f.service.subscribe(() => { throw new Error('observer failed'); });
  const removeFailing = f.service.registerPrivateCleanup(() => { throw new Error('cleanup failed'); });
  const cleanup = jest.fn();
  f.service.registerPrivateCleanup(cleanup);
  await expect(f.service.login(LOGIN_B)).rejects.toMatchObject({ code: 'PRIVATE_CLEANUP_FAILED' });
  expect(cleanup).toHaveBeenCalled();
  expect(f.service.getSnapshot().user).toBeNull();
  expect(f.auth.login).toHaveBeenCalledTimes(1);
  expect(f.stored()).toBeNull();
  removeFailing();
  await f.service.login(LOGIN_B);
  expect(f.service.getSnapshot().user).toEqual(USER_B);
});

it('does not replay a refresh after a lost response or timeout', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  f.auth.refresh.mockRejectedValueOnce(new ApiError('timeout'));
  f.auth.logout.mockRejectedValueOnce(new ApiError('network'));
  await expect(f.service.refresh()).rejects.toMatchObject({ kind: 'timeout' });
  expect(f.auth.refresh).toHaveBeenCalledTimes(1);
  expect(f.service.getSnapshot()).toMatchObject({
    status: 'anonymous', user: null, notice: { logout: { revocation: 'unconfirmed' } },
  });
  expect(f.stored()).toBeNull();
});

it('marks revocation as unconfirmed if logout happens before a pending login has returned its proof', async () => {
  const f = fixture();
  const response = deferred<MobileSessionDto>();
  f.auth.login.mockReturnValueOnce(response.promise);
  const login = f.service.login(LOGIN_A);
  const refusal = expect(login).rejects.toMatchObject({ code: 'SESSION_CHANGED' });
  await until(() => f.auth.login.mock.calls.length === 1);
  await expect(f.service.logout()).resolves.toMatchObject({ revocation: 'unconfirmed' });
  response.resolve(dto(USER_A));
  await refusal;
  expect(f.service.getSnapshot().user).toBeNull();
  expect(f.stored()).toBeNull();
  expect(f.auth.logout).toHaveBeenCalledWith({ refreshToken: dto(USER_A).refreshToken });
});

it('attempts revocation after a stale restoration fails without touching B', async () => {
  const f = fixture();
  f.seed('stored-A');
  const response = deferred<MobileSessionDto>();
  f.auth.refresh.mockReturnValueOnce(response.promise);
  const restoring = f.service.restore();
  await until(() => f.auth.refresh.mock.calls.length === 1);
  await f.service.logout();
  await f.service.login(LOGIN_B);
  f.auth.logout.mockRejectedValueOnce(new ApiError('network'));
  response.reject(new ApiError('timeout'));
  await restoring;
  expect(f.auth.logout).toHaveBeenCalledWith({ refreshToken: 'stored-A' });
  expect(f.service.getSnapshot()).toMatchObject({ user: USER_B, notice: { reason: 'previous_session' } });
  expect(f.stored()).toBe(dto(USER_B).refreshToken);
});

it('keeps a failed revocation of A visible even if the following login also fails', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  f.auth.logout.mockRejectedValueOnce(new ApiError('network'));
  f.auth.login.mockRejectedValueOnce(new ApiError('unauthorized'));
  await expect(f.service.login(LOGIN_B)).rejects.toMatchObject({ kind: 'unauthorized' });
  expect(f.service.getSnapshot()).toMatchObject({ user: null, notice: { reason: 'previous_session' } });
  expect(f.stored()).toBeNull();
});

it('reports a late revocation failure after the following session has already logged out', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  const revoking = deferred<undefined>();
  f.auth.logout.mockReturnValueOnce(revoking.promise);
  const loginB = f.service.login(LOGIN_B);
  await until(() => f.service.getSnapshot().user?.id === USER_B.id);
  await f.service.logout();
  revoking.reject(new ApiError('network'));
  await loginB;
  expect(f.service.getSnapshot()).toMatchObject({ user: null, notice: { reason: 'previous_session' } });
  expect(f.stored()).toBeNull();
});

it('reports failed native deletion, locks old credentials and clears them before a later restoration attempt', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  f.store.clear.mockRejectedValueOnce(new Error('delete failed'));
  await expect(f.service.logout()).resolves.toMatchObject({ storageCleared: false });
  expect(f.service.getSnapshot().user).toBeNull();
  expect(f.stored()).toBe(dto().refreshToken);
  await expect(f.service.authorize(f.service.scope())).rejects.toMatchObject({ kind: 'unauthorized' });
  await f.service.restore();
  expect(f.stored()).toBeNull();
  expect(f.auth.refresh).not.toHaveBeenCalled();
});

it('prevents a refresh response from restoring account A after logout', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  const response = deferred<MobileSessionDto>();
  f.auth.refresh.mockReturnValueOnce(response.promise);
  const refresh = f.service.refresh();
  const refusal = expect(refresh).rejects.toMatchObject({ code: 'SESSION_CHANGED' });
  await f.service.logout();
  response.resolve(dto(USER_A, 2));
  await refusal;
  expect(f.service.getSnapshot().user).toBeNull();
  expect(f.stored()).toBeNull();
  expect(f.auth.logout).toHaveBeenCalledWith({ refreshToken: dto(USER_A, 2).refreshToken });
});

it('keeps account B intact when an old refresh from account A completes', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  const response = deferred<MobileSessionDto>();
  f.auth.refresh.mockReturnValueOnce(response.promise);
  const refresh = f.service.refresh();
  const refusal = expect(refresh).rejects.toMatchObject({ code: 'SESSION_CHANGED' });
  await f.service.login(LOGIN_B);
  response.resolve(dto(USER_A, 2));
  await refusal;
  expect(f.service.getSnapshot().user).toEqual(USER_B);
  expect(f.stored()).toBe(dto(USER_B).refreshToken);
  expect(f.auth.logout).not.toHaveBeenCalledWith({ refreshToken: dto(USER_B).refreshToken });
});

it('serializes a pending native write before logout deletion and the following account B write', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  const writing = deferred<void>();
  f.store.write.mockImplementationOnce(async () => writing.promise);
  const refresh = f.service.refresh();
  const refusal = expect(refresh).rejects.toMatchObject({ code: 'SESSION_CHANGED' });
  await until(() => f.store.write.mock.calls.length === 2);
  const logout = f.service.logout();
  const loginB = f.service.login(LOGIN_B);
  expect(f.service.getSnapshot().user).toBeNull();
  writing.resolve();
  await Promise.all([refusal, logout, loginB]);
  expect(f.stored()).toBe(dto(USER_B).refreshToken);
  expect(f.service.getSnapshot().user).toEqual(USER_B);
});

it.each([
  { ...dto(USER_A, 2), user: USER_B },
  dto(USER_A, 1),
  { ...dto(USER_A, 2), refreshTokenExpiresAt: '2035-01-01T00:00:00.000Z' },
  { ...dto(USER_A, 2), accessTokenExpiresAt: '2020-01-01T00:00:00.000Z' },
])('refuses an invalid rotation response without retaining private access', async (invalid) => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  f.auth.refresh.mockResolvedValueOnce(invalid);
  await expect(f.service.refresh()).rejects.toBeInstanceOf(ApiError);
  expect(f.service.getSnapshot().user).toBeNull();
  expect(f.stored()).toBeNull();
});
