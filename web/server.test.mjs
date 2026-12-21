import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStaticServer } from './server.mjs';

let root;
let parent;
let server;
let baseUrl;

function request(path, method = 'GET', accept = '*/*') {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const req = httpRequest(url, { method, headers: { accept } }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

beforeAll(async () => {
  parent = await mkdtemp(join(tmpdir(), 'marketplace-static-test-'));
  root = join(parent, 'public');
  await mkdir(root);
  await mkdir(join(root, 'images'));
  await writeFile(join(root, 'index.html'), '<!doctype html><html><body><div id="root"></div></body></html>');
  await writeFile(join(root, 'images', 'product.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  await writeFile(join(parent, 'outside.txt'), 'outside the static root');
  server = createStaticServer(root, 'https://api.example.test');
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
  if (parent) await rm(parent, { recursive: true, force: true });
});

describe('production static server', () => {
  it('uses the compiled API origin for CSP and fails closed on malformed configuration', async () => {
    await writeFile(join(root, 'api-config.json'), JSON.stringify({ apiOrigin: 'https://shared-api.example.test' }));
    const configured = createStaticServer(root);
    await new Promise(resolve => configured.listen(0, '127.0.0.1', resolve));
    try {
      const response = await fetch(`http://127.0.0.1:${configured.address().port}/images/product.jpg`);
      expect(response.headers.get('Content-Security-Policy')).toContain('https://shared-api.example.test');
      expect(response.headers.get('Content-Security-Policy')).toContain('wss://shared-api.example.test');
    } finally { await new Promise(resolve => configured.close(resolve)); }
    await writeFile(join(root, 'api-config.json'), '{malformed');
    expect(() => createStaticServer(root)).toThrow('Invalid public API configuration');
    await rm(join(root, 'api-config.json'));
  });
  it('requires HTTPS for a non-local browser API origin', () => {
    expect(() => createStaticServer(root, 'http://api.example.test')).toThrow(/HTTPS origin/);
    expect(() => createStaticServer(root, 'https://api.example.test/api/v1')).toThrow(/HTTPS origin/);
  });
  it('rejects wildcards and CSP separators in the configured API host', () => {
    for (const host of ['*.example.test', '%2A.example.test', 'a;b.test', 'a,b.test']) {
      expect(() => createStaticServer(root, `https://${host}`)).toThrow(/HTTPS origin/);
    }
  });

  it('serves product JPEGs with a renderable image MIME type and security headers', async () => {
    const response = await request('/images/product.jpg');
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('image/jpeg');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(response.headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(response.headers['permissions-policy']).toContain('camera=()');
    expect(response.headers['content-security-policy']).toContain("default-src 'self'");
    expect(response.headers['content-security-policy']).toContain("object-src 'none'");
    expect(response.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(response.headers['content-security-policy']).toContain("script-src 'self'");
    expect(response.headers['content-security-policy']).not.toMatch(/'unsafe-(?:inline|eval)'/);
    expect(response.headers['content-security-policy']).toContain('https://api.example.test wss://api.example.test');
  });

  it('serves the SPA shell only for extensionless browser navigation routes', async () => {
    const home = await request('/', 'GET', 'text/html');
    const route = await request('/produit/example', 'GET', 'text/html');
    const missingAsset = await request('/images/missing.jpg', 'GET', 'image/avif,image/webp,*/*');
    expect(home.status).toBe(200);
    expect(home.body.toString()).toContain('<div id="root"></div>');
    expect(route.status).toBe(200);
    expect(route.headers['content-type']).toContain('text/html');
    expect(missingAsset.status).toBe(404);
    expect(missingAsset.headers['content-type']).toBe('text/plain; charset=utf-8');
    expect(missingAsset.body.toString()).toBe('Not found');
  });

  it('rejects unsupported methods and malformed or escaping paths', async () => {
    const unsupported = await request('/', 'OPTIONS', 'text/html');
    const traversal = await request('/%2e%2e%2foutside.txt');
    expect(unsupported.status).toBe(405);
    expect(unsupported.headers.allow).toBe('GET, HEAD');
    expect(traversal.status).toBe(400);
    expect(traversal.headers['content-type']).toBe('text/plain; charset=utf-8');
    const malformed = await request('/%zz');
    expect(malformed.status).toBe(400);
    expect(malformed.headers['content-type']).toBe('text/plain; charset=utf-8');
  });
});
describe('media upload origin in the CSP', () => {
  const original = process.env.MEDIA_UPLOAD_ORIGIN;
  afterAll(() => { if (original === undefined) delete process.env.MEDIA_UPLOAD_ORIGIN; else process.env.MEDIA_UPLOAD_ORIGIN = original; });
  const csp = () => {
    const s = createStaticServer(root, 'https://api.example.test');
    return new Promise((resolve, reject) => {
      s.once('error', reject);
      s.listen(0, '127.0.0.1', () => {
        const req = httpRequest(new URL('/', `http://127.0.0.1:${s.address().port}`), (res) => { res.resume(); res.on('end', () => s.close(() => resolve(res.headers['content-security-policy']))); });
        req.on('error', reject); req.end();
      });
    });
  };
  it('adds nothing when unset and keeps img-src self', async () => {
    delete process.env.MEDIA_UPLOAD_ORIGIN;
    const policy = await csp();
    expect(policy).toContain("img-src 'self' data:");
    expect(policy).not.toContain('amazonaws');
  });
  it('adds a validated https origin to connect-src only', async () => {
    process.env.MEDIA_UPLOAD_ORIGIN = 'https://bucket.s3.eu-north-1.amazonaws.com';
    const policy = await csp();
    expect(policy).toMatch(/connect-src [^;]*https:\/\/bucket\.s3\.eu-north-1\.amazonaws\.com/);
    expect(policy).toContain("img-src 'self' data:;");
  });
  it('requires a single concrete HTTPS origin for media uploads', () => {
    for (const bad of ['http://bucket.example.test', 'https://bucket.example.test/path', 'https://user@bucket.example.test',
      'https://*.example.test', 'https://a;b.test', 'https://a,b.test']) {
      process.env.MEDIA_UPLOAD_ORIGIN = bad;
      expect(() => createStaticServer(root, 'https://api.example.test')).toThrow('MEDIA_UPLOAD_ORIGIN');
    }
  });
});
