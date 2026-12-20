import { Writable } from 'node:stream';
import type { Router } from 'express';
import { createApp } from '../../src/app/createApp.js';
import type { Messaging } from '../../src/app/messaging.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { parseConfig } from '../../src/infrastructure/config.js';
import { createLogger } from '../../src/infrastructure/logger.js';
import type { QuotaLimits } from '../../src/middlewares/quotas.js';
import type { AssistantOptions } from '../../src/modules/assistant/assistant.routes.js';
import type { MediaStorage } from '../../src/modules/media/media.storage.js';
import type { SessionEvents } from '../../src/modules/auth/session-events.js';

export const ALLOWED_ORIGIN = 'http://localhost:5173';

export const TEST_ENV = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  CORS_ORIGINS: ALLOWED_ORIGIN,
  TRUST_PROXY: 'false',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/marketplace_dev',
  DATABASE_URL_TEST: 'postgresql://user:pass@localhost:5433/marketplace_test',
  JWT_ACCESS_SECRET: 'test-only-access-secret-0123456789abcdef',
} as const;

/**
 * Default limits of the abuse quotas in tests: high enough that suites written
 * before Phase 7 keep their behaviour. Pass `quotas: {}` for production limits.
 */
export const RELAXED_QUOTAS: Readonly<QuotaLimits> = Object.freeze({
  registerPerIp: 10_000,
  productCreatesPerUser: 10_000,
  productUpdatesPerUser: 10_000,
  productImagesPerUser: 10_000,
  conversationOpensPerUser: 10_000,
  productSearchesPerIp: 10_000,
});

export interface TestAppOptions {
  env?: Record<string, string>;
  extendApiRouter?: (router: Router) => void;
  /** Database client for tests that hit the real test database (see testDb.ts). */
  prisma?: PrismaClient;
  /** When true, logs are captured in memory instead of being discarded. */
  captureLogs?: boolean;
  /** Session revocation events, to observe what realtime (Phase 5) will receive. */
  sessionEvents?: SessionEvents;
  /** Messaging services, to share them with a realtime server under test. */
  messaging?: Messaging;
  /** Assistant overrides (provider, deadline, quotas, catalogue search). */
  assistant?: AssistantOptions;
  /** Picture storage (in-memory fake); omitted: built from the env, so unset means pictures disabled. */
  media?: MediaStorage | null;
  /** Abuse quota limits; defaults to RELAXED_QUOTAS, `{}` gives the production limits. */
  quotas?: Partial<QuotaLimits>;
}

export function buildTestApp({
  env = {},
  extendApiRouter,
  prisma,
  captureLogs = false,
  sessionEvents,
  messaging,
  assistant,
  media,
  quotas = RELAXED_QUOTAS,
}: TestAppOptions = {}) {
  const config = parseConfig({ ...TEST_ENV, ...(captureLogs ? { LOG_LEVEL: 'info' } : {}), ...env });
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      lines.push(chunk.toString());
      callback();
    },
  });
  const logger = createLogger(config, stream);
  const app = createApp({
    config,
    logger,
    ...(prisma ? { prisma } : {}),
    ...(extendApiRouter ? { extendApiRouter } : {}),
    ...(sessionEvents ? { sessionEvents } : {}),
    ...(messaging ? { messaging } : {}),
    ...(assistant ? { assistant } : {}),
    ...(media !== undefined ? { media } : {}),
    quotas,
  });
  return { app, logger, logs: () => lines.join('') };
}
