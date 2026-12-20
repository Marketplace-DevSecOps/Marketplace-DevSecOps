import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, clearSession, getAccessToken, setAccessToken, toProduct } from './api';

const user = {
  id: '9d2e4c61-3a5b-4f7c-8e9d-1a2b3c4d5e6f', email: 'hanane@example.test', displayName: 'Hanane', role: 'USER',
  createdAt: '2026-01-01T12:00:00.000Z',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('web API session transport', () => {
  it('preserves the canonical server version and availability of an owned listing after a mutation', () => {
    const owned = { id: '11111111-1111-4111-8111-111111111111', title: 'Fictitious listing', description: 'Fictitious public text',
      price: '125.00', currency: 'MAD' as const, categoryId: '22222222-2222-4222-8222-222222222222',
      seller: { id: user.id, displayName: user.displayName }, createdAt: user.createdAt, updatedAt: user.createdAt,
      version: 7, status: 'ACTIVE' as const };
    expect(toProduct(owned, [], user.id)).toMatchObject({ version: 7, active: true, ownerId: user.id });
    expect(toProduct({ ...owned, status: 'REMOVED' }, [], user.id, 99)).toMatchObject({ version: 7, active: false });
  });
  beforeEach(() => { clearSession(); document.cookie = 'mp_csrf=csrf%2Bvalue; path=/'; });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); document.cookie = 'mp_csrf=; Max-Age=0; path=/'; clearSession(); });

  it('keeps access tokens in memory and rejects whitespace-bearing tokens', () => {
    setAccessToken('opaque-token');
    expect(getAccessToken()).toBe('opaque-token');
    expect(localStorage.length).toBe(0);
    setAccessToken('bad token');
    expect(getAccessToken()).toBeNull();
  });

  it('does not send logout or refresh requests when the CSRF cookie is absent or malformed', async () => {
    const fetcher = vi.fn(async () => json(undefined, 204));
    vi.stubGlobal('fetch', fetcher);

    document.cookie = 'mp_csrf=; Max-Age=0; path=/';
    await expect(api.logout()).rejects.toThrow('jeton CSRF est absent');
    expect(fetcher).not.toHaveBeenCalled();

    document.cookie = 'mp_csrf=%; path=/';
    await expect(api.logout()).rejects.toThrow('jeton CSRF est invalide');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('requires explicit loopback HTTP opt-in in a compiled build and always rejects remote HTTP', async () => {
    vi.stubEnv('DEV', false); vi.stubEnv('VITE_ALLOW_LOCAL_HTTP', 'false');
    vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:3000/api/v1');
    const fetcher = vi.fn(async () => json({ items: [] }));
    vi.stubGlobal('fetch', fetcher);
    await expect(api.categories()).rejects.toThrow('Configuration API invalide');
    expect(fetcher).not.toHaveBeenCalled();
    vi.stubEnv('VITE_ALLOW_LOCAL_HTTP', 'true');
    await expect(api.categories()).resolves.toEqual({ items: [] });
    vi.stubEnv('VITE_API_BASE_URL', 'http://example.test/api/v1');
    await expect(api.categories()).rejects.toThrow('Configuration API invalide');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('coalesces parallel 401 renewals and retries with the new access token', async () => {
    setAccessToken('expired-token');
    const calls: Array<{ path: string; authorization: string | null; csrf: string | null }> = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input)); const headers = new Headers(init?.headers);
      calls.push({ path: url.pathname, authorization: headers.get('Authorization'), csrf: headers.get('X-CSRF-Token') });
      if (url.pathname.endsWith('/auth/refresh')) return json({ accessToken: 'fresh-token', expiresIn: 300 });
      if (headers.get('Authorization') === 'Bearer expired-token') return json({ error: { code: 'UNAUTHORIZED', message: 'Unauthorized', correlationId: 'test' } }, 401);
      if (url.pathname.endsWith('/users/me')) return json(user);
      if (url.pathname.endsWith('/users/me/products')) return json({ items: [], nextCursor: null });
      return json({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    }));

    const [profile, listings] = await Promise.all([api.me(), api.myProducts()]);
    expect(profile.name).toBe('Hanane');
    expect(listings.items).toEqual([]);
    expect(getAccessToken()).toBe('fresh-token');
    expect(calls.filter((call) => call.path.endsWith('/auth/refresh'))).toHaveLength(1);
    expect(calls.find((call) => call.path.endsWith('/auth/refresh'))?.csrf).toBe('csrf+value');
    expect(calls.filter((call) => call.authorization === 'Bearer fresh-token')).toHaveLength(2);
  });

  it('does not restore an old refresh response after logout or clear the new account', async () => {
    setAccessToken('account-a');
    let finish!: (response: Response) => void;
    const delayed = new Promise<Response>(resolve => { finish = resolve; });
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith('/auth/refresh')) return delayed;
      if (path.endsWith('/auth/login')) return json({ accessToken: 'account-b', expiresIn: 300, user });
      return json({ error: { code: 'UNAUTHORIZED', correlationId: 'test' } }, 401);
    });
    vi.stubGlobal('fetch', fetcher);
    const old = api.me();
    const refusal = expect(old).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => expect(fetcher.mock.calls.some(([input]) => String(input).endsWith('/auth/refresh'))).toBe(true));
    clearSession();
    await api.login({ email: user.email, password: 'Fictitious test input only' });
    finish(json({ accessToken: 'late-account-a', expiresIn: 300 }));
    await refusal;
    expect(getAccessToken()).toBe('account-b');
  });

  it('does not automatically replay non-idempotent assistant mutations after 401', async () => {
    setAccessToken('expired-token');
    const fetcher = vi.fn(async () => json({ error: { code: 'UNAUTHORIZED' } }, 401));
    vi.stubGlobal('fetch', fetcher);
    await expect(api.assistant('Fictitious question')).rejects.toMatchObject({ status: 401 });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
