import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpError, InvalidResponseError, request, setAccessToken } from './http';
import { z } from 'zod';

const schema = z.object({ ok: z.boolean() });
afterEach(() => { vi.unstubAllGlobals(); setAccessToken(null); });

describe('shared HTTP client', () => {
  it('uses an in-memory bearer token and includes cookies for the agreed API origin', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock); setAccessToken('memory-only-token');
    await expect(request('/test', { schema })).resolves.toEqual({ ok: true });
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer memory-only-token');
    expect(init.credentials).toBe('include');
  });

  it('normalizes API failures without exposing server messages', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'NOT_ALLOWED', message: 'private detail' } }), { status: 403, headers: { 'Content-Type': 'application/json', 'X-Request-Id': 'req-demo-1' } })));
    let error: unknown;
    try { await request('/test', { schema }); } catch (caught) { error = caught; }
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 403, code: 'NOT_ALLOWED', requestId: 'req-demo-1' });
    expect((error as Error).message).not.toContain('private detail');
  });

  it('rejects malformed response JSON against the caller schema', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: 'yes' }), { status: 200 })));
    await expect(request('/test', { schema })).rejects.toBeInstanceOf(InvalidResponseError);
  });

  it('rejects external and protocol-relative paths before making a request', async () => {
    const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
    await expect(request('//example.test/path', { schema })).rejects.toThrow(TypeError);
    await expect(request('https://example.test/path', { schema })).rejects.toThrow(TypeError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
