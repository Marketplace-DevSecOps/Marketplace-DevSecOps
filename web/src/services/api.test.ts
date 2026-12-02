import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, clearSession, getAccessToken, setAccessToken } from './api';

const user = {
  id: '9d2e4c61-3a5b-4f7c-8e9d-1a2b3c4d5e6f', email: 'hanane@example.test', displayName: 'Hanane', role: 'USER',
  createdAt: '2026-01-01T12:00:00.000Z',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('web API session transport', () => {
  beforeEach(() => { clearSession(); document.cookie = 'mp_csrf=csrf%2Bvalue; path=/'; });
  afterEach(() => { vi.unstubAllGlobals(); document.cookie = 'mp_csrf=; Max-Age=0; path=/'; clearSession(); });

  it('keeps access tokens in memory and rejects whitespace-bearing tokens', () => {
    setAccessToken('opaque-token');
    expect(getAccessToken()).toBe('opaque-token');
    expect(localStorage.length).toBe(0);
    setAccessToken('bad token');
    expect(getAccessToken()).toBeNull();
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
});
