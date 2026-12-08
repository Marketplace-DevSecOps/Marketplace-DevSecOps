// API-12 in-flight guard with a provider that ignores the abort signal: the
// user's slot stays held after the 503 until the provider call settles (or the
// ceiling passes), so one user cannot stack provider calls; other users are
// never blocked.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AssistantProvider } from '../../../src/modules/assistant/providers/provider.js';
import { createMockAssistantProvider } from '../../../src/modules/assistant/providers/mock-provider.js';
import { chat, NO_QUOTA, seedCatalogue } from '../../helpers/assistant.js';
import { signIn } from '../../helpers/products.js';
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

interface Deferred {
  promise: Promise<unknown>;
  resolve: (value: unknown) => void;
}

function deferred(): Deferred {
  let resolve: (value: unknown) => void = () => undefined;
  const promise = new Promise<unknown>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** While `hang` is set, every call returns its pending promise and ignores the signal; otherwise the real mock answers. */
function switchableProvider(): { provider: AssistantProvider; hang: { current: Deferred | null } } {
  const real = createMockAssistantProvider();
  const hang: { current: Deferred | null } = { current: null };
  return {
    hang,
    provider: {
      mode: 'mock',
      complete: (input, options) => (hang.current !== null ? hang.current.promise : real.complete(input, options)),
    },
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('in-flight slot with a provider that ignores the signal', () => {
  it('stays held after the 503 until the provider call settles', async () => {
    const { provider, hang } = switchableProvider();
    const pending = deferred();
    hang.current = pending;
    const { app } = buildTestApp({ prisma, assistant: { provider, timeoutMs: 200, quota: NO_QUOTA } });
    const member = await signIn(app);

    expect((await chat(app, member, { message: 'lampe' })).status).toBe(503);
    hang.current = null;

    const blocked = await chat(app, member, { message: 'lampe' });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(blocked.headers['retry-after']).toBe('1');

    pending.resolve({ text: 'trop tard' });
    await flush();
    const after = await chat(app, member, { message: 'lampe' });
    expect(after.status).not.toBe(429);
    expect(after.status).toBe(200);
  });

  it('is released after the ceiling when the provider never settles', async () => {
    const { provider, hang } = switchableProvider();
    hang.current = deferred();
    const { app } = buildTestApp({
      prisma,
      assistant: { provider, timeoutMs: 200, quota: { ...NO_QUOTA, inFlightCeilingMs: 300 } },
    });
    const member = await signIn(app);

    expect((await chat(app, member, { message: 'lampe' })).status).toBe(503);
    hang.current = null;
    expect((await chat(app, member, { message: 'lampe' })).status).toBe(429);

    await sleep(400);
    const after = await chat(app, member, { message: 'lampe' });
    expect(after.status).not.toBe(429);
    expect(after.status).toBe(200);
  });

  it('never blocks another user', async () => {
    const { provider, hang } = switchableProvider();
    const pending = deferred();
    hang.current = pending;
    const { app } = buildTestApp({ prisma, assistant: { provider, timeoutMs: 200, quota: NO_QUOTA } });
    const userA = await signIn(app);
    const userB = await signIn(app);

    expect((await chat(app, userA, { message: 'lampe' })).status).toBe(503);
    hang.current = null;
    expect((await chat(app, userA, { message: 'lampe' })).status).toBe(429);
    expect((await chat(app, userB, { message: 'lampe' })).status).toBe(200);

    pending.resolve({ text: 'trop tard' });
    await flush();
  });
});
