import { AxiosHeaders, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { createHttpClient } from '../services/http';
import { createUsersService } from '../services/users';
import { createAuthService } from '../services/auth';
import type { MobileSessionDto } from '../schemas/api';
import { deferred, dto, fixture, LOGIN_A, LOGIN_B, USER_A, USER_B, until } from './helpers/sessionFixture';

const config = { mode: 'mock' as const, baseURL: 'https://api.example.invalid/api/v1', timeoutMs: 15000 };
function response(request: InternalAxiosRequestConfig, status: number, data: unknown) {
  return { status, data, config: request, statusText: 'Test', headers: new AxiosHeaders() };
}
const denied = (request: InternalAxiosRequestConfig) => response(request, 401, {
  error: { code: 'UNAUTHORIZED', message: 'Authentication is required.', correlationId: 'test-401' },
});

it('groups parallel 401s behind one refresh and retries each GET once using the rotated access token', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  const pending = deferred<MobileSessionDto>();
  f.auth.refresh.mockReturnValueOnce(pending.promise);
  const adapter = jest.fn<ReturnType<AxiosAdapter>, Parameters<AxiosAdapter>>(async (request) =>
    request.headers.get('Authorization') === 'Bearer ' + dto().accessToken
      ? denied(request) : response(request, 200, USER_A));
  const users = createUsersService(createHttpClient(config, { adapter, session: f.service }));
  const first = users.getMe();
  const second = users.getMe();
  await until(() => f.auth.refresh.mock.calls.length === 1 && adapter.mock.calls.length === 2);
  pending.resolve(dto(USER_A, 2));
  await expect(Promise.all([first, second])).resolves.toEqual([USER_A, USER_A]);
  expect(f.auth.refresh).toHaveBeenCalledTimes(1);
  expect(adapter).toHaveBeenCalledTimes(4);
  expect(f.stored()).toBe(dto(USER_A, 2).refreshToken);
});

it('does not dispatch the retried request before the new refresh has been saved', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  const writing = deferred<void>();
  f.store.write.mockImplementationOnce(async () => writing.promise);
  const adapter = jest.fn<ReturnType<AxiosAdapter>, Parameters<AxiosAdapter>>()
    .mockImplementationOnce(async (request) => denied(request))
    .mockImplementation(async (request) => response(request, 200, USER_A));
  const promise = createUsersService(createHttpClient(config, { adapter, session: f.service })).getMe();
  await until(() => f.store.write.mock.calls.length === 2);
  expect(adapter).toHaveBeenCalledTimes(1);
  writing.resolve();
  await expect(promise).resolves.toEqual(USER_A);
  expect(adapter).toHaveBeenCalledTimes(2);
});

it('stops after a second 401 and removes private access', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  const adapter = jest.fn<ReturnType<AxiosAdapter>, Parameters<AxiosAdapter>>(async (request) => denied(request));
  const users = createUsersService(createHttpClient(config, { adapter, session: f.service }));
  await expect(users.getMe()).rejects.toMatchObject({ code: 'SESSION_CHANGED' });
  expect(adapter).toHaveBeenCalledTimes(2);
  expect(f.auth.refresh).toHaveBeenCalledTimes(1);
  expect(f.service.getSnapshot().user).toBeNull();
});

it('never replays a mutation or refreshes recursively for the auth endpoints', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  const adapter = jest.fn<ReturnType<AxiosAdapter>, Parameters<AxiosAdapter>>(async (request) => denied(request));
  const client = createHttpClient(config, { adapter, session: f.service });
  await expect(createUsersService(client).updateMe({ displayName: 'Nom fictif' })).rejects.toBeDefined();
  expect(adapter).toHaveBeenCalledTimes(1);
  expect(f.auth.refresh).not.toHaveBeenCalled();
  await expect(createAuthService(client).refresh({ refreshToken: 'test-opaque-proof' }))
    .rejects.toMatchObject({ kind: 'unauthorized' });
  expect(adapter).toHaveBeenCalledTimes(2);
  expect(f.auth.refresh).not.toHaveBeenCalled();
});

it('discards a late response from A after login as B, including when an adapter ignores cancellation', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  const pending = deferred<ReturnType<typeof response>>();
  let request!: InternalAxiosRequestConfig;
  const adapter = jest.fn<ReturnType<AxiosAdapter>, Parameters<AxiosAdapter>>((config) => {
    request = config;
    return pending.promise;
  });
  const promise = createUsersService(createHttpClient(config, { adapter, session: f.service })).getMe();
  const refusal = expect(promise).rejects.toMatchObject({ code: 'SESSION_CHANGED' });
  await until(() => adapter.mock.calls.length === 1);
  await f.service.login(LOGIN_B);
  pending.resolve(response(request, 200, USER_A));
  await refusal;
  expect(f.service.getSnapshot().user).toEqual(USER_B);
  expect(f.stored()).toBe(dto(USER_B).refreshToken);
});

it('does not resend old requests using B credentials when logout occurs during shared refresh', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  const refresh = deferred<MobileSessionDto>();
  f.auth.refresh.mockReturnValueOnce(refresh.promise);
  const adapter = jest.fn<ReturnType<AxiosAdapter>, Parameters<AxiosAdapter>>(async (request) => denied(request));
  const promise = createUsersService(createHttpClient(config, { adapter, session: f.service })).getMe();
  const refusal = expect(promise).rejects.toMatchObject({ code: 'SESSION_CHANGED' });
  await until(() => f.auth.refresh.mock.calls.length === 1);
  await f.service.logout();
  await f.service.login(LOGIN_B);
  refresh.resolve(dto(USER_A, 2));
  await refusal;
  await until(() => f.auth.logout.mock.calls.some(([body]) => body.refreshToken === dto(USER_A, 2).refreshToken));
  expect(adapter).toHaveBeenCalledTimes(1);
  expect(f.service.getSnapshot().user).toEqual(USER_B);
});

it('lets one caller cancel its wait without cancelling the shared refresh for another caller', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  const refresh = deferred<MobileSessionDto>();
  f.auth.refresh.mockReturnValueOnce(refresh.promise);
  const adapter = jest.fn<ReturnType<AxiosAdapter>, Parameters<AxiosAdapter>>(async (request) =>
    request.headers.get('Authorization') === 'Bearer ' + dto().accessToken
      ? denied(request) : response(request, 200, USER_A));
  const users = createUsersService(createHttpClient(config, { adapter, session: f.service }));
  const abort = new AbortController();
  const first = users.getMe({ signal: abort.signal });
  const cancellation = expect(first).rejects.toMatchObject({ kind: 'cancelled' });
  const second = users.getMe();
  await until(() => f.auth.refresh.mock.calls.length === 1 && adapter.mock.calls.length === 2);
  abort.abort();
  await cancellation;
  refresh.resolve(dto(USER_A, 2));
  await expect(second).resolves.toEqual(USER_A);
  expect(f.auth.refresh).toHaveBeenCalledTimes(1);
  expect(adapter).toHaveBeenCalledTimes(3);
});
