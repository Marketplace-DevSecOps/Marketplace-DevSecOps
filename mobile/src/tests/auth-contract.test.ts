import { AxiosHeaders, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { loginInput, registerInput } from '../schemas/api';
import { httpError } from '../services/errors';
import { createServices } from '../services/serviceFactory';
import { createSessionTransport } from '../services/sessionTransport';
import { CLOCK, LOGIN_A, USER_A } from './helpers/sessionFixture';

const config = { mode: 'real' as const, baseURL: 'https://api.example.invalid/api/v1', timeoutMs: 15000 };
const wire = { accessToken: 'fictitious-access', refreshToken: 'fictitious_refresh', expiresIn: 600 };
const backendUser = { ...USER_A, role: 'USER', createdAt: '2026-11-29T00:00:00.000Z' };
function harness(loginResponse: unknown = { ...wire, user: backendUser }) {
  const requests: InternalAxiosRequestConfig[] = [];
  const adapter: AxiosAdapter = async (request) => {
    requests.push(request);
    const data = request.url === '/auth/mobile/login' ? loginResponse
      : request.url === '/auth/mobile/refresh' ? { ...wire, accessToken: 'fictitious-new-access', refreshToken: 'fictitious_new_refresh' }
      : request.url === '/users/me' ? backendUser : '';
    return { status: request.url === '/auth/mobile/logout' ? 204 : 200, data,
      headers: new AxiosHeaders(), statusText: 'Simulation', config: request };
  };
  const api = createServices(config, { adapter });
  const auth = createSessionTransport({ auth: api.auth, source: 'real', now: () => CLOCK,
    readUser: (accessToken) => createServices(config, { adapter, accessToken: () => accessToken }).users.getMe() });
  return { requests, auth, api };
}

it('consumes actual backend login and refresh shapes while retaining the internal session representation', async () => {
  const h = harness();
  const session = await h.auth.login(LOGIN_A);
  expect(session.user).toEqual(USER_A);
  expect(session).toMatchObject({ tokenType: 'Bearer', accessTokenExpiresAt: new Date(CLOCK + 600000).toISOString() });
  expect(session).not.toHaveProperty('expiresIn');
  expect(session.user).not.toHaveProperty('role');
  const rotated = await h.auth.refresh({ refreshToken: session.refreshToken }, { refreshTokenExpiresAt: session.refreshTokenExpiresAt });
  expect(rotated.refreshTokenExpiresAt).toBe(session.refreshTokenExpiresAt);
  expect(rotated.user).toEqual(USER_A);
  expect(h.requests.map((r) => r.url)).toEqual(['/auth/mobile/login', '/auth/mobile/refresh', '/users/me']);
  expect(h.requests[0]!.headers.has('Authorization')).toBe(false);
  expect(h.requests[1]!.headers.has('Authorization')).toBe(false);
  expect(h.requests[2]!.headers.get('Authorization')).toBe('Bearer fictitious-new-access');
});

it.each([
  { ...wire, expiresIn: 0, user: backendUser },
  { ...wire, expiresIn: '600', user: backendUser },
  { ...wire, user: { id: USER_A.id } },
  { accessToken: wire.accessToken, refreshToken: wire.refreshToken, user: backendUser },
])('rejects invalid wire responses without manufacturing success', async (response) => {
  await expect(harness(response).auth.login(LOGIN_A)).rejects.toMatchObject({ kind: 'invalid_response' });
});

it('keeps server password policies separate, counts Unicode code points and never normalizes passwords', () => {
  expect(loginInput.safeParse({ email: 'x', password: 'x' }).success).toBe(true);
  expect(loginInput.safeParse({ email: 'x', password: '' }).success).toBe(false);
  expect(loginInput.safeParse({ email: 'x', password: '😀'.repeat(128) }).success).toBe(true);
  expect(loginInput.safeParse({ email: 'x', password: '😀'.repeat(129) }).success).toBe(false);
  const base = { email: ' A@example.invalid ', displayName: ' Fictif ' };
  expect(registerInput.parse({ ...base, password: 'aaaaaaaaaaaa' })).toEqual({
    email: 'a@example.invalid', displayName: 'Fictif', password: 'aaaaaaaaaaaa',
  });
  expect(registerInput.parse({ ...base, password: ' aaaaaaaaaa ' }).password).toBe(' aaaaaaaaaa ');
  expect(registerInput.safeParse({ ...base, password: 'aaaaaaaaaaa' }).success).toBe(false);
  expect(registerInput.safeParse({ ...base, password: '😀'.repeat(12) }).success).toBe(true);
  expect(registerInput.safeParse({ ...base, displayName: 'Fictif\tinterdit', password: 'aaaaaaaaaaaa' }).success).toBe(false);
});

it('preserves INVALID_CREDENTIALS as distinct from an expired protected session', () => {
  const error = httpError(401, { error: { code: 'INVALID_CREDENTIALS', message: 'Do not show raw text', correlationId: 'test-auth' } }, {}, CLOCK, 'real');
  expect(error).toMatchObject({ kind: 'unauthorized', code: 'INVALID_CREDENTIALS' });
  expect(error.message).not.toContain('Do not show raw text');
});
