import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Prisma 7 does not load .env itself; mirror src/server.ts.
if (existsSync('.env')) process.loadEnvFile('.env');

const migrationUrl = process.env.DATABASE_URL_MIGRATE || process.env.DATABASE_URL;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  // Only migrate/seed commands need a URL; `prisma generate` works without one.
  // DATABASE_URL_MIGRATE (owner role, CLI only) wins over DATABASE_URL (the app
  // role) when set; see docs/backend/db-roles.md. The running app never reads it.
  // Test resets (scripts/reset-test-db.ts, tests/globalSetup.ts) set both to
  // DATABASE_URL_TEST (prismaTestEnv in tests/helpers/testDbGuard.ts).
  ...(migrationUrl ? { datasource: { url: migrationUrl } } : {}),
});
