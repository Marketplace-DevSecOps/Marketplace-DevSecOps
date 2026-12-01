// API-12 resilience: provider timeout, failure, malformed output and a
// catalogue outage all give the same neutral 503, quickly, without partial
// data or internal details, and release the user's in-flight slot.
import type request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppError } from '../../../src/middlewares/errors.js';
import { createMockAssistantProvider, MOCK_INTERNAL_DETAIL, type MockFault } from '../../../src/modules/assistant/providers/mock-provider.js';
import type { AssistantOptions } from '../../../src/modules/assistant/assistant.routes.js';
import { chat, NO_QUOTA, seedCatalogue } from '../../helpers/assistant.js';
import { neutralError, signIn } from '../../helpers/products.js';
import { buildTestApp } from '../../helpers/testApp.js';
import { createTestPrisma, truncateAll } from '../../helpers/testDb.js';

const prisma = createTestPrisma();

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  await seedCatalogue(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

const NEUTRAL_503 = { code: 'SERVICE_UNAVAILABLE', message: 'The service is temporarily unavailable.' };

function expectNeutral503(res: request.Response): void {
  expect(res.status).toBe(503);
  expect(neutralError(res)).toEqual(NEUTRAL_503);
  expect(Object.keys(res.body)).toEqual(['error']);
  expect(res.headers['cache-control']).toBe('no-store');
}

/** Runs one failing turn, then checks the next turn of the same user is not 429 (slot released). */
async function failingTurn(options: AssistantOptions) {
  let failing = true;
  const real = createMockAssistantProvider();
  const provider = options.provider ?? real;
  const products = options.products;
  const { app, logs } = buildTestApp({
    prisma,
    captureLogs: true,
    assistant: {
      quota: NO_QUOTA,
      ...options,
      provider: {
        mode: 'mock',
        complete: (input, callOptions) => (failing ? provider.complete(input, callOptions) : real.complete(input, callOptions)),
      },
      ...(products
        ? {
            products: {
              search: (query) => (failing ? products.search(query) : Promise.resolve({ items: [], nextCursor: null })),
            },
          }
        : {}),
    },
  });
  const member = await signIn(app);
  const started = performance.now();
  const res = await chat(app, member, { message: 'lampe' });
  const elapsed = performance.now() - started;
  failing = false;
  // A provider that never settles holds the slot until the in-flight ceiling (chat-inflight.test.ts).
  const ceilingMs = options.quota?.inFlightCeilingMs;
  if (ceilingMs !== undefined) await new Promise((resolve) => setTimeout(resolve, ceilingMs + 100));
  const next = await chat(app, member, { message: 'lampe' });
  expect(next.status).toBe(200);
  return { res, elapsed, logs };
}

const fault = (name: MockFault) => createMockAssistantProvider({ fault: name });

describe('provider timeout', () => {
  it('answers 503 within 2 s with a 200 ms deadline and a provider that never settles', async () => {
    const { res, elapsed, logs } = await failingTurn({
      provider: fault('timeout'),
      timeoutMs: 200,
      quota: { ...NO_QUOTA, inFlightCeilingMs: 200 },
    });
    expectNeutral503(res);
    expect(elapsed).toBeLessThan(2000);
    expect(logs()).toContain('"outcome":"timeout"');
  });

  it('uses ASSISTANT_TIMEOUT_MS when no override is given', async () => {
    const { app } = buildTestApp({
      prisma,
      env: { ASSISTANT_TIMEOUT_MS: '1000' },
      assistant: { provider: fault('timeout'), quota: NO_QUOTA },
    });
    const member = await signIn(app);
    const started = performance.now();
    const res = await chat(app, member, { message: 'lampe' });
    expectNeutral503(res);
    expect(performance.now() - started).toBeGreaterThanOrEqual(900);
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

describe('provider failure', () => {
  it('answers 503 without the internal detail, a stack or an unhandled error log', async () => {
    const { res, logs } = await failingTurn({ provider: fault('throw') });
    expectNeutral503(res);
    const output = logs();
    const body = JSON.stringify(res.body);
    expect(body).not.toContain(MOCK_INTERNAL_DETAIL);
    expect(body).not.toContain('stack');
    // pino-http logs its own synthetic "failed with status code 503" error for any 5xx;
    // nothing of the provider's error (message or stack frames) may appear.
    expect(output).not.toContain(MOCK_INTERNAL_DETAIL);
    expect(output).not.toContain('upstream failure');
    expect(output).not.toContain('mock-provider');
    expect(output).not.toContain('unhandled error');
    expect(output).toContain('"msg":"assistant turn failed"');
  });

  it('answers 503 with no partial reply for a malformed output', async () => {
    const { res, logs } = await failingTurn({ provider: fault('malformed') });
    expectNeutral503(res);
    expect(res.body.reply).toBeUndefined();
    expect(res.body.products).toBeUndefined();
    expect(logs()).toContain('"outcome":"malformed_output"');
  });
});

describe('catalogue outage', () => {
  it('answers 503 when the database is unreachable during the tool, without logging the cause', async () => {
    const { res, logs } = await failingTurn({
      products: { search: () => Promise.reject(new Error('connect ECONNREFUSED 127.0.0.1:5432')) },
    });
    expectNeutral503(res);
    expect(logs()).not.toContain('ECONNREFUSED');
    expect(logs()).not.toContain('unhandled error');
    expect(logs()).toContain('"outcome":"tool_error"');
  });

  it('answers 503 when the products service reports SERVICE_UNAVAILABLE (statement timeout)', async () => {
    const { res } = await failingTurn({
      products: { search: () => Promise.reject(new AppError('SERVICE_UNAVAILABLE')) },
    });
    expectNeutral503(res);
  });
});
