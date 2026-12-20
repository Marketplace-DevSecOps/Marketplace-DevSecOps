import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { initializeLocalCategories } from '../../scripts/init-local-categories.js';

describe('safe shared project category bootstrap', () => {
  it.each([
    { NODE_ENV: 'production', DATABASE_URL: 'postgresql://fixture:fixture@localhost/marketplace_dev' },
    { NODE_ENV: 'development', DATABASE_URL: 'postgresql://fixture:fixture@remote.example.test/marketplace_dev' },
    { NODE_ENV: 'development', DATABASE_URL: 'postgresql://fixture:fixture@localhost/production' },
  ])('refuses an unsafe target before any database operation', async environment => {
    const upsert = vi.fn();
    await expect(initializeLocalCategories({ category: { upsert } } as unknown as Pick<PrismaClient, 'category'>, environment)).rejects.toThrow();
    expect(upsert).not.toHaveBeenCalled();
  });
  it('creates only missing public categories and never changes an existing status', async () => {
    const upsert = vi.fn().mockResolvedValue({});
    await expect(initializeLocalCategories({ category: { upsert } } as unknown as Pick<PrismaClient, 'category'>,
      { NODE_ENV: 'development', DATABASE_URL: 'postgresql://fixture:fixture@db-dev/marketplace_dev' })).resolves.toBe(3);
    expect(upsert).toHaveBeenCalledTimes(3);
    for (const [input] of upsert.mock.calls) expect(input).toMatchObject({ create: { isActive: true }, update: {} });
  });
});
