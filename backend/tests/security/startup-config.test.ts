// CORS allowlist checked at startup: wildcards, `null` and non-origin entries
// are refused in every environment, and the server refuses to start with them.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ConfigError, parseConfig } from '../../src/infrastructure/config.js';
import { buildTestApp, TEST_ENV } from '../helpers/testApp.js';

const BACKEND_DIR = fileURLToPath(new URL('../../', import.meta.url));
const ENVIRONMENTS = {
  development: { ...TEST_ENV, NODE_ENV: 'development' },
  production: { ...TEST_ENV, NODE_ENV: 'production', JWT_ACCESS_SECRET: randomBytes(36).toString('base64url') },
};
const REFUSED_ORIGINS = ['*', 'https://*.example.com', 'null', 'https://app.example.com/', 'http://localhost:5173, *'];

function configIssues(env: Record<string, string>): string[] {
  try {
    parseConfig(env);
  } catch (err) {
    if (err instanceof ConfigError) return [...err.issues];
    throw err;
  }
  return [];
}

describe('CORS_ORIGINS at startup', () => {
  describe.each(Object.entries(ENVIRONMENTS))('%s', (_name, base) => {
    it('accepts the base configuration', () => {
      expect(configIssues(base)).toEqual([]);
    });

    it.each(REFUSED_ORIGINS)('refuses %s without echoing it', (origin) => {
      const issues = configIssues({ ...base, CORS_ORIGINS: origin });
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatch(/^CORS_ORIGINS /);
      expect(issues[0]).not.toContain(origin.replace('http://localhost:5173, ', ''));
    });
  });

  it("the server exits with code 1 when CORS_ORIGINS='*', naming the variable but not the value", async () => {
    const child = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
      cwd: BACKEND_DIR,
      // The process environment wins over backend/.env (process.loadEnvFile keeps existing variables).
      env: { ...process.env, NODE_ENV: 'development', LOG_LEVEL: 'silent', CORS_ORIGINS: '*' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    let stdout = '';
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    const code = await new Promise<number | null>((resolve) => {
      const timer = setTimeout(() => {
        child.kill();
        resolve(null);
      }, 10_000);
      child.once('exit', (exitCode) => {
        clearTimeout(timer);
        resolve(exitCode);
      });
    });
    expect(code).toBe(1);
    expect(stderr).toContain('CORS_ORIGINS');
    expect(stderr).not.toContain('*');
    expect(stdout).not.toContain('server listening');
  }, 15_000);

  it('a request with Origin: null is refused with 403 CORS_FORBIDDEN', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/api/v1/health').set('Origin', 'null');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CORS_FORBIDDEN');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
