import type { RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { AppError } from '../../middlewares/errors.js';
import { getAuth } from '../../middlewares/requireAuth.js';

/** Assistant quotas (API-12): Abdelilah's IA-08 targets, plus a per-IP ceiling. */
export const ASSISTANT_QUOTA_WINDOW_MS = 60_000;
export const ASSISTANT_REQUESTS_PER_USER_PER_MINUTE = 10;
export const ASSISTANT_REQUESTS_PER_IP_PER_MINUTE = 30;

export interface AssistantQuotaOptions {
  perUser?: number;
  perIp?: number;
  windowMs?: number;
}

export interface AssistantLimiters {
  /** Before requireAuth: unauthenticated floods count against the IP. */
  perIp: RequestHandler;
  /** After requireAuth and before validation: invalid bodies count too. */
  perUser: RequestHandler;
}

/**
 * Same library, store and 429 handler as the login quotas
 * (src/middlewares/rateLimit.ts). Every request counts, successful or not:
 * each turn costs provider time. The MemoryStore is per process (shared store
 * needed with several instances, Phase 7).
 */
export function createAssistantLimiters({
  perUser = ASSISTANT_REQUESTS_PER_USER_PER_MINUTE,
  perIp = ASSISTANT_REQUESTS_PER_IP_PER_MINUTE,
  windowMs = ASSISTANT_QUOTA_WINDOW_MS,
}: AssistantQuotaOptions = {}): AssistantLimiters {
  const common = {
    windowMs,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // Retry-After is set by the library before the handler runs.
    handler: (_req, _res, next) => {
      next(new AppError('RATE_LIMITED'));
    },
  } as const satisfies Parameters<typeof rateLimit>[0];
  return {
    perIp: rateLimit({
      ...common,
      limit: perIp,
      identifier: 'assistant-ip',
      keyGenerator: (req) => ipKeyGenerator(req.ip ?? 'unknown'),
    }),
    perUser: rateLimit({
      ...common,
      limit: perUser,
      identifier: 'assistant-user',
      keyGenerator: (req) => getAuth(req).userId,
    }),
  };
}

/**
 * One turn at a time per user: a second concurrent request is 429 with
 * `Retry-After: 1`. The slot is released when the response ends or the
 * connection closes, whatever the outcome.
 */
export function createInFlightGuard(): RequestHandler {
  const running = new Set<string>();
  return (req, res, next) => {
    const { userId } = getAuth(req);
    if (running.has(userId)) {
      res.set('Retry-After', '1');
      next(new AppError('RATE_LIMITED'));
      return;
    }
    running.add(userId);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      running.delete(userId);
    };
    res.once('finish', release);
    res.once('close', release);
    next();
  };
}
