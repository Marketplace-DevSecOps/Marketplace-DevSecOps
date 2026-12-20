import { defineConfig } from 'vitest/config';

// Invoked only by the guarded local integration runner, with an ephemeral API.
export default defineConfig({ test: {
  environment: 'node', include: ['integration/shared-backend.test.ts'],
  fileParallelism: false, testTimeout: 30000, hookTimeout: 30000,
} });
