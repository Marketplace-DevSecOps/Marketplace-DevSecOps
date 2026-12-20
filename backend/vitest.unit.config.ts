import { defineConfig } from 'vitest/config';

// Unit and transport doubles only: no global database setup/reset.
export default defineConfig({ test: {
  environment: 'node', fileParallelism: false, restoreMocks: true,
  include: ['tests/unit/**/*.test.ts', 'tests/assistant/unit/**/*.test.ts', 'tests/realtime/**/*.test.ts'],
} });
