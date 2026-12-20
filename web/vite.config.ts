import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';

function publicApiConfig(mode: string): Plugin {
  // loadEnv already gives existing process variables priority over dotenv files.
  const values = loadEnv(mode, '.', 'VITE_');
  let api: URL;
  try { api = new URL(values.VITE_API_BASE_URL || 'http://localhost:3000/api/v1'); }
  catch { throw new Error('Invalid public API configuration'); }
  if (api.username || api.password || api.search || api.hash || api.pathname.replace(/\/$/, '') !== '/api/v1'
    || (api.protocol !== 'https:' && !(api.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(api.hostname)))) {
    throw new Error('Invalid public API configuration');
  }
  return { name: 'marketplace-public-api-origin', generateBundle() {
    // One build input configures both the client and its runtime CSP. No secrets.
    this.emitFile({ type: 'asset', fileName: 'api-config.json', source: JSON.stringify({ apiOrigin: api.origin }) });
  } };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), publicApiConfig(mode)],
  test: { environment: 'jsdom', setupFiles: ['./src/test/setup.ts'], clearMocks: true, env: { VITE_DEMO_MODE: 'true' },
    exclude: ['integration/**', 'e2e/**', '**/node_modules/**'],
    coverage: { provider: 'v8', include: ['src/**/*.{ts,tsx}', 'server.mjs', 'vite.config.ts', 'playwright.integration.config.ts'],
      exclude: ['**/*.test.*', '**/*.d.ts', 'src/test/**'] } },
  build: {
    rollupOptions: {
      onwarn(warning, warn) {
        if (warning.code === 'INVALID_ANNOTATION' && warning.id?.includes('/zod/')) return;
        warn(warning);
      },
    },
  },
}));
