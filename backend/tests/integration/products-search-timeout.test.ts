// Forces the catalogue search statement_timeout (API-05) and checks that it
// answers 503 SERVICE_UNAVAILABLE through the central error handler, not 500.
// A second database client holds an ACCESS EXCLUSIVE lock on "Product": the
// search SELECT waits for it, and statement_timeout counts lock waits.
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { validate } from '../../src/middlewares/validate.js';
import { createProductsController, searchProductsSchemas } from '../../src/modules/products/products.controller.js';
import { createProductsRepository } from '../../src/modules/products/products.repository.js';
import { createProductsService } from '../../src/modules/products/products.service.js';
import { buildTestApp } from '../helpers/testApp.js';
import { createCategory, createProduct, createTestPrisma, createUser, truncateAll } from '../helpers/testDb.js';

const PATH = '/api/v1/test/search-timeout';

const prisma = createTestPrisma();
const locker = createTestPrisma();
const controller = createProductsController(
  createProductsService(createProductsRepository(prisma, { statementTimeoutMs: 200 })),
);
const { app, logs } = buildTestApp({
  prisma,
  captureLogs: true,
  extendApiRouter: (router) => {
    router.get('/test/search-timeout', validate(searchProductsSchemas), controller.search);
  },
});

/** Holds the lock in an interactive transaction until `release()` is called. */
async function lockProducts(): Promise<{ release: () => Promise<void> }> {
  let signalLocked!: () => void;
  let releaseLock!: () => void;
  const locked = new Promise<void>((resolve) => {
    signalLocked = resolve;
  });
  const released = new Promise<void>((resolve) => {
    releaseLock = resolve;
  });
  const transaction = locker.$transaction(
    async (tx) => {
      await tx.$executeRaw`LOCK TABLE "Product" IN ACCESS EXCLUSIVE MODE`;
      signalLocked();
      await released;
    },
    { timeout: 15_000, maxWait: 5_000 },
  );
  await Promise.race([locked, transaction]);
  return {
    release: async () => {
      releaseLock();
      await transaction;
    },
  };
}

beforeAll(async () => {
  await prisma.$connect();
  await locker.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  const seller = await createUser(prisma);
  const category = await createCategory(prisma);
  await createProduct(prisma, { sellerId: seller.id, categoryId: category.id }, { title: 'Lampe x' });
});

afterAll(async () => {
  await locker.$disconnect();
  await prisma.$disconnect();
});

describe('GET /products statement timeout', () => {
  it('answers 503 SERVICE_UNAVAILABLE, not 500, when the search exceeds statement_timeout', async () => {
    const lock = await lockProducts();
    let res: request.Response;
    try {
      res = await request(app).get(PATH).query({ q: 'x' });
    } finally {
      await lock.release();
    }

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(logs()).not.toContain('unhandled error');
  });

  it('answers 200 with a page through the same route when nothing holds the lock', async () => {
    const res = await request(app).get(PATH).query({ q: 'x' });

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.nextCursor).toBeNull();
  });
});
