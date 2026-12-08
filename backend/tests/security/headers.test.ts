import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildTestApp } from '../helpers/testApp.js';

/** JSON-API policy: nothing may load, frame the API, change the base URL or submit a form. */
const CSP = "default-src 'none';frame-ancestors 'none';base-uri 'none';form-action 'none'";

describe('security headers', () => {
  const { app } = buildTestApp();

  const responses = {
    'GET /health (200)': () => request(app).get('/api/v1/health'),
    'GET unknown route (404)': () => request(app).get('/api/v1/unknown'),
    'POST malformed JSON (400)': () =>
      request(app).post('/api/v1/auth/register').set('Content-Type', 'application/json').send('{"a":'),
    'GET /users/me without a token (401)': () => request(app).get('/api/v1/users/me'),
  };

  it.each(Object.entries(responses))('%s: JSON-API Helmet headers, no x-powered-by, no HSTS outside production', async (label, send) => {
    const res = await send();
    expect(String(res.status)).toBe(/\((\d{3})\)/.exec(label)?.[1]);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['content-security-policy']).toBe(CSP);
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['strict-transport-security']).toBeUndefined();
  });

  it('sends HSTS for one year with includeSubDomains (no preload) when NODE_ENV=production', async () => {
    const production = buildTestApp({
      env: { NODE_ENV: 'production', JWT_ACCESS_SECRET: randomBytes(36).toString('base64url') },
    });
    for (const path of ['/api/v1/health', '/api/v1/unknown']) {
      const res = await request(production.app).get(path);
      expect(res.headers['strict-transport-security']).toBe('max-age=31536000; includeSubDomains');
      expect(res.headers['content-security-policy']).toBe(CSP);
      expect(res.headers['x-frame-options']).toBe('DENY');
    }
  });
});
