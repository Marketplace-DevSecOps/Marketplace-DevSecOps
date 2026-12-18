import { defineConfig } from 'vitest/config';

// No database reset: runner portability is independent from server integration.
export default defineConfig({ test: {
  environment: 'node', include: ['tests/unit/messaging-campaign-helpers.test.ts'],
  restoreMocks: true,
} });
