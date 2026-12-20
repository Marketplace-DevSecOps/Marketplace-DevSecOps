import type { Request, RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { AppError } from './errors.js';
import { getAuth } from './requireAuth.js';

/** Quotas on abuse-prone flows (Phase 7). Login, messaging and assistant quotas live with their modules. */
export const QUOTA_HOUR_MS = 3_600_000;
export const QUOTA_MINUTE_MS = 60_000;
/** POST /auth/register per IP per hour (account farming). */
export const REGISTRATIONS_PER_IP_PER_HOUR = 20;
/** POST /products per user per hour (listing spam). */
export const PRODUCT_CREATES_PER_USER_PER_HOUR = 20;
/** PATCH /products/:id per user per hour. */
export const PRODUCT_UPDATES_PER_USER_PER_HOUR = 60;
/** Picture upload slots, confirmations and deletions per user per hour (image decoding costs CPU). */
export const PRODUCT_IMAGE_OPS_PER_USER_PER_HOUR = 60;
/** POST /conversations per user per hour, re-opens included. */
export const CONVERSATION_OPENS_PER_USER_PER_HOUR = 60;
/** GET /products (public search) per IP per minute (scraping). */
export const PRODUCT_SEARCHES_PER_IP_PER_MINUTE = 120;

export interface QuotaLimits {
  registerPerIp: number;
  productCreatesPerUser: number;
  productUpdatesPerUser: number;
  productImagesPerUser: number;
  conversationOpensPerUser: number;
  productSearchesPerIp: number;
}

export const DEFAULT_QUOTA_LIMITS: Readonly<QuotaLimits> = Object.freeze({
  registerPerIp: REGISTRATIONS_PER_IP_PER_HOUR,
  productCreatesPerUser: PRODUCT_CREATES_PER_USER_PER_HOUR,
  productUpdatesPerUser: PRODUCT_UPDATES_PER_USER_PER_HOUR,
  productImagesPerUser: PRODUCT_IMAGE_OPS_PER_USER_PER_HOUR,
  conversationOpensPerUser: CONVERSATION_OPENS_PER_USER_PER_HOUR,
  productSearchesPerIp: PRODUCT_SEARCHES_PER_IP_PER_MINUTE,
});

export interface AbuseLimiters {
  /** Before validation: invalid bodies count too. */
  register: RequestHandler;
  /** Before validation, no session needed. */
  productSearch: RequestHandler;
  /** After requireAuth and before validation. */
  productCreate: RequestHandler;
  /** After requireAuth and before validation. */
  productUpdate: RequestHandler;
  /** After requireAuth and before validation. */
  productImage: RequestHandler;
  /** After requireAuth and before validation. */
  conversationOpen: RequestHandler;
}

/**
 * Same library, 429 handler and headers as the login and assistant quotas
 * (src/middlewares/rateLimit.ts). Every request counts, whatever its outcome.
 * Limits are constants; `overrides` exists for tests only.
 *
 * The default MemoryStore is per process and resets on restart: a deployment
 * with several API instances needs a shared store passed through
 * express-rate-limit's `store` option (e.g. rate-limit-redis), and a shared
 * store for the messaging quotas (src/modules/messages/messages.quota.ts).
 */
export function createAbuseLimiters(overrides: Partial<QuotaLimits> = {}, multiplier = 1): AbuseLimiters {
  const scaled: QuotaLimits = {
    registerPerIp: DEFAULT_QUOTA_LIMITS.registerPerIp * multiplier,
    productCreatesPerUser: DEFAULT_QUOTA_LIMITS.productCreatesPerUser * multiplier,
    productUpdatesPerUser: DEFAULT_QUOTA_LIMITS.productUpdatesPerUser * multiplier,
    productImagesPerUser: DEFAULT_QUOTA_LIMITS.productImagesPerUser * multiplier,
    conversationOpensPerUser: DEFAULT_QUOTA_LIMITS.conversationOpensPerUser * multiplier,
    productSearchesPerIp: DEFAULT_QUOTA_LIMITS.productSearchesPerIp * multiplier,
  };
  const limits = { ...scaled, ...overrides };
  const common = {
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // Retry-After is set by the library before the handler runs.
    handler: (_req, _res, next) => {
      next(new AppError('RATE_LIMITED'));
    },
  } as const satisfies Parameters<typeof rateLimit>[0];
  // ipKeyGenerator groups an IPv6 /56, so one host cannot rotate addresses.
  const byIp = (req: Request) => ipKeyGenerator(req.ip ?? 'unknown');
  const byUser = (req: Request) => getAuth(req).userId;
  return {
    register: rateLimit({
      ...common,
      windowMs: QUOTA_HOUR_MS,
      limit: limits.registerPerIp,
      identifier: 'register-ip',
      keyGenerator: byIp,
    }),
    productSearch: rateLimit({
      ...common,
      windowMs: QUOTA_MINUTE_MS,
      limit: limits.productSearchesPerIp,
      identifier: 'product-search-ip',
      keyGenerator: byIp,
    }),
    productCreate: rateLimit({
      ...common,
      windowMs: QUOTA_HOUR_MS,
      limit: limits.productCreatesPerUser,
      identifier: 'product-create-user',
      keyGenerator: byUser,
    }),
    productUpdate: rateLimit({
      ...common,
      windowMs: QUOTA_HOUR_MS,
      limit: limits.productUpdatesPerUser,
      identifier: 'product-update-user',
      keyGenerator: byUser,
    }),
    productImage: rateLimit({
      ...common,
      windowMs: QUOTA_HOUR_MS,
      limit: limits.productImagesPerUser,
      identifier: 'product-image-user',
      keyGenerator: byUser,
    }),
    conversationOpen: rateLimit({
      ...common,
      windowMs: QUOTA_HOUR_MS,
      limit: limits.conversationOpensPerUser,
      identifier: 'conversation-open-user',
      keyGenerator: byUser,
    }),
  };
}
