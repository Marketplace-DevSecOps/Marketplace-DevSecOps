import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, clearSession, safeMediaUrl, setAccessToken, toProduct, validateImageFile } from './api';
import { productResponseSchema } from '../domain';
const productId = '11111111-1111-4111-8111-111111111111';
const imageId = '4c9d1e2f-6a7b-4c8d-9e0f-1a2b3c4d5e6f';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const file = (type = 'image/png', size = 10) => new File([new Uint8Array(size)], 'a.png', { type });
const dto = { id: productId, title: 'Lampe', description: 'Texte', price: '10.00', currency: 'MAD' as const,
  categoryId: '22222222-2222-4222-8222-222222222222', seller: { id: '33333333-3333-4333-8333-333333333333', displayName: 'Hanane' },
  createdAt: '2026-01-01T12:00:00.000Z', updatedAt: '2026-01-01T12:00:00.000Z' };
afterEach(() => { vi.unstubAllGlobals(); clearSession(); });
describe('product pictures', () => {
  it('parses products with or without images', () => {
    expect(productResponseSchema.parse(dto).images).toEqual([]);
    const image = { id: imageId, url: 'http://localhost:3000/media/a/b.webp', width: 10, height: 20 };
    expect(productResponseSchema.parse({ ...dto, images: [image] }).images).toEqual([image]);
    expect(productResponseSchema.safeParse({ ...dto, images: [{ ...image, extra: 1 }] }).success).toBe(false);
  });
  it('only keeps same-origin /media/ urls', () => {
    expect(safeMediaUrl('http://localhost:3000/media/p/i.webp')).toBe('http://localhost:3000/media/p/i.webp');
    for (const bad of ['http://evil.test/media/p/i.webp', 'http://localhost:3000/other/i.webp', 'javascript:alert(1)', 'data:image/png;base64,AA', '/media/x.webp', 'http://localhost:3000/media/p/i.webp?x=1']) expect(safeMediaUrl(bad)).toBeNull();
    const ok = { id: imageId, url: 'http://localhost:3000/media/p/i.webp', width: 1, height: 1 };
    const product = toProduct({ ...dto, images: [ok, { ...ok, id: productId, url: 'https://evil.test/media/x.webp' }] }, []);
    expect(product.images).toEqual([ok]);
  });
  it('checks type and size on the client', () => {
    expect(validateImageFile(file())).toBe('');
    expect(validateImageFile(file('image/gif'))).toMatch(/Format/);
    expect(validateImageFile(file('image/png', 5 * 1024 * 1024 + 1))).toMatch(/trop lourde/);
    expect(validateImageFile(file('image/png', 0))).toMatch(/vide/);
  });
  it('reserves, uploads with the file last, then confirms', async () => {
    setAccessToken('tok');
    const calls: Array<{ url: string; method?: string; body?: BodyInit | null }> = [];
    const confirmed = { id: imageId, url: 'http://localhost:3000/media/p/i.webp', width: 5, height: 5 };
    vi.stubGlobal('fetch', vi.fn(async (url: URL | string, init?: RequestInit) => {
      calls.push({ url: String(url), method: init?.method, body: init?.body });
      if (String(url).endsWith('/upload-url')) return json({ imageId, upload: { url: 'https://bucket.s3.amazonaws.com/', fields: { key: 'k', 'Content-Type': 'image/png' } }, expiresInSeconds: 300 }, 201);
      if (String(url).startsWith('https://bucket')) return new Response(null, { status: 204 });
      return json(confirmed);
    }));
    const steps: string[] = [];
    await expect(api.uploadProductImage(productId, file(), (s) => steps.push(s))).resolves.toEqual(confirmed);
    expect(steps).toEqual(['prepare', 'upload', 'confirm']);
    expect(calls.map((c) => c.method)).toEqual(['POST', 'POST', 'POST']);
    expect(calls[0]!.url).toContain(`/products/${productId}/images/upload-url`);
    const keys = [...(calls[1]!.body as FormData).keys()];
    expect(keys).toEqual(['key', 'Content-Type', 'file']);
    expect(calls[2]!.url).toContain(`/products/${productId}/images/${imageId}/confirm`);
  });
  it('stops before confirm when S3 refuses, and rejects invalid files without any request', async () => {
    setAccessToken('tok');
    const fetcher = vi.fn(async (url: URL | string) => String(url).endsWith('/upload-url')
      ? json({ imageId, upload: { url: 'https://bucket.s3.amazonaws.com/', fields: {} }, expiresInSeconds: 300 }, 201)
      : new Response('no', { status: 403 }));
    vi.stubGlobal('fetch', fetcher);
    await expect(api.uploadProductImage(productId, file())).rejects.toThrow('refusé');
    expect(fetcher).toHaveBeenCalledTimes(2);
    fetcher.mockClear();
    await expect(api.uploadProductImage(productId, file('text/plain'))).rejects.toThrow('Format');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('refuses a non-https upload url and deletes a picture', async () => {
    setAccessToken('tok');
    const fetcher = vi.fn(async (url: URL | string) => String(url).endsWith('/upload-url')
      ? json({ imageId, upload: { url: 'http://bucket.example.test/', fields: {} }, expiresInSeconds: 300 }, 201) : new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetcher);
    await expect(api.uploadProductImage(productId, file())).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
    await api.removeProductImage(productId, imageId);
    const [url, init] = fetcher.mock.calls[1] as unknown as [URL, RequestInit];
    expect(init.method).toBe('DELETE');
    expect(String(url)).toContain(`/products/${productId}/images/${imageId}`);
  });
});