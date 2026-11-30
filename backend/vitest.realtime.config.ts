import { defineConfig } from 'vitest/config';

// Transport tests use explicit service doubles, no PostgreSQL setup/reset.
export default defineConfig({ test: {
  environment: 'node', include: ['tests/realtime/**/*.test.ts'], restoreMocks: true,
  fileParallelism: false, testTimeout: 10000,
} });
