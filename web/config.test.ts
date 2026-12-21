// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConfigEnv } from 'vite';
import viteConfig from './vite.config';

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });
type BuildFixture = {
  plugins: { name: string; generateBundle(): void }[];
  build: { rollupOptions: { onwarn(warning: { code: string; id: string }, warn: () => void): void } };
};
const buildConfig = () => {
  if (typeof viteConfig !== 'function') throw new Error('Expected a Vite configuration factory');
  return viteConfig({ mode: 'test', command: 'build' } as ConfigEnv) as BuildFixture;
};

describe('public API build configuration', () => {
  it.each(['https://api.example.com/api/v1', 'http://localhost:3000/api/v1',
    'http://127.0.0.1:3000/api/v1', 'http://[::1]:3000/api/v1'])('emits the CSP origin for %s', url => {
    vi.stubEnv('VITE_API_BASE_URL', url);
    const config = buildConfig();
    const plugin = config.plugins.find((item) => item.name === 'marketplace-public-api-origin')!;
    const emitFile = vi.fn();
    plugin.generateBundle.call({ emitFile });
    expect(emitFile).toHaveBeenCalledWith({ type: 'asset', fileName: 'api-config.json',
      source: JSON.stringify({ apiOrigin: new URL(url).origin }) });
  });
  it('uses the local API when no public value is configured', () => {
    vi.stubEnv('VITE_API_BASE_URL', '');
    const config = buildConfig();
    const emitFile = vi.fn();
    config.plugins.find((item) => item.name === 'marketplace-public-api-origin')!.generateBundle.call({ emitFile });
    expect(JSON.parse(emitFile.mock.calls[0][0].source).apiOrigin).toBe('http://localhost:3000');
  });
  it.each(['invalid', 'http://api.example.com/api/v1', 'https://user:pass@example.com/api/v1',
    'https://example.com/api/v1?token=fixture', 'https://example.com/api/v1#fragment',
    'https://example.com/other', 'ftp://example.com/api/v1'])('rejects an unsafe build input: %s', url => {
    vi.stubEnv('VITE_API_BASE_URL', url);
    expect(buildConfig).toThrow('Invalid public API configuration');
  });
  it('only suppresses the known dependency annotation warning', () => {
    vi.stubEnv('VITE_API_BASE_URL', '');
    const warn = vi.fn();
    const onwarn = buildConfig().build.rollupOptions.onwarn;
    onwarn({ code: 'INVALID_ANNOTATION', id: '/node_modules/zod/file.js' }, warn);
    expect(warn).not.toHaveBeenCalled();
    const warning = { code: 'OTHER', id: '/src/app.ts' };
    onwarn(warning, warn);
    expect(warn).toHaveBeenCalledWith(warning);
  });
});

describe('isolated browser runner configuration', () => {
  it.each(['', 'https://example.com'])('rejects a non-local integration origin: %s', async baseURL => {
    vi.stubEnv('TEAM_WEB_URL', baseURL);
    await expect(import('./playwright.integration.config')).rejects.toThrow('isolated project integration runner');
  });
  it('rejects unknown browser channels', async () => {
    vi.stubEnv('TEAM_WEB_URL', 'http://localhost:4000');
    vi.stubEnv('PLAYWRIGHT_CHANNEL', 'unknown');
    await expect(import('./playwright.integration.config')).rejects.toThrow('Unsupported test browser channel');
  });
  it.each(['', 'chrome', 'msedge'])('keeps browser runs isolated for channel %s', async channel => {
    vi.stubEnv('TEAM_WEB_URL', 'http://localhost:4000');
    vi.stubEnv('PLAYWRIGHT_CHANNEL', channel);
    const { default: config } = await import('./playwright.integration.config');
    expect(config.workers).toBe(1);
    expect(config.use?.baseURL).toBe('http://localhost:4000');
    expect(config.use?.launchOptions?.chromiumSandbox).toBe(true);
  });
});
