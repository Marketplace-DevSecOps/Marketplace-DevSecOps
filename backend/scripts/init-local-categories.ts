/** Bootstrap public categories only; never creates accounts or resets existing data. */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { assertSafeSeedTarget } from '../prisma/seed-guard.js';

const labels = ['Électronique', 'Maison', 'Livres'] as const;
export async function initializeLocalCategories(prisma: Pick<PrismaClient, 'category'>, environment: NodeJS.ProcessEnv) {
  assertSafeSeedTarget(environment);
  for (const label of labels) await prisma.category.upsert({ where: { label }, create: { label, isActive: true }, update: {} });
  return labels.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let prisma: PrismaClient | undefined;
  try {
    if (existsSync('.env')) process.loadEnvFile('.env');
    assertSafeSeedTarget(process.env);
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL ?? '' }) });
    await initializeLocalCategories(prisma, process.env);
    process.stdout.write('Local public categories ready; existing data preserved.\n');
  } catch {
    process.stderr.write('Local category initialization failed. Check the local development database configuration.\n');
    process.exitCode = 1;
  } finally { await prisma?.$disconnect(); }
}
