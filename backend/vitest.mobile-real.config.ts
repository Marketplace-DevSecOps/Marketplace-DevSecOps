import { defineConfig } from 'vitest/config';

// validate-mobile-local.mjs supplies a fresh, guarded cluster and applies the
// shared SQL migrations. No Prisma CLI download or reset of an existing DB.
export default defineConfig({ test: {
  environment: 'node', fileParallelism: false, restoreMocks: true,
  include: ['tests/security/messaging-campaign.test.ts', 'tests/integration/messaging-interop.test.ts'],
} });
