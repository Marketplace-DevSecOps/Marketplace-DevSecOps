import type { RequestHandler, Response } from 'express';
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
  /** Scales the default limits (QUOTA_MULTIPLIER); explicit perUser/perIp win. */
  multiplier?: number;
  /** In-flight slot ceiling after the response (tests); defaults to ASSISTANT_INFLIGHT_CEILING_MS. */
  inFlightCeilingMs?: number;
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
  multiplier = 1,
  perUser = ASSISTANT_REQUESTS_PER_USER_PER_MINUTE * multiplier,
  perIp = ASSISTANT_REQUESTS_PER_IP_PER_MINUTE * multiplier,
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
 * Longest time a user's in-flight slot stays held after the response, waiting
 * for provider calls that ignore the abort signal to settle.
 */
export const ASSISTANT_INFLIGHT_CEILING_MS = 30_000;

/** Provider calls started for each guarded request (see trackProviderCall). */
const providerCalls = new WeakMap<Response, Promise<unknown>[]>();

/**
 * Records a provider call of the request's turn, so the in-flight slot is only
 * released once it settles. No-op when the request is not behind the guard.
 */
export function trackProviderCall(res: Response, call: Promise<unknown>): void {
  providerCalls.get(res)?.push(call);
}

/** Resolves when every tracked call has settled (calls added meanwhile included) or after `ceilingMs`. */
function settledOrCeiling(calls: Promise<unknown>[], ceilingMs: number): Promise<void> {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ceilingMs);
    timer.unref();
    const waitAll = async () => {
      let seen = -1;
      while (seen !== calls.length) {
        seen = calls.length;
        await Promise.allSettled(calls);
      }
    };
    void waitAll().then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

export interface InFlightGuardOptions {
  /** Defaults to ASSISTANT_INFLIGHT_CEILING_MS. */
  ceilingMs?: number;
}

/**
 * One turn at a time per user: a second concurrent request is 429 with
 * `Retry-After: 1`. When the response ends or the connection closes, whatever
 * the outcome, the slot is released once every tracked provider call has
 * settled, or at most `ceilingMs` later: a provider that ignores the signal
 * cannot let one user run several calls at once.
 */
export function createInFlightGuard({ ceilingMs = ASSISTANT_INFLIGHT_CEILING_MS }: InFlightGuardOptions = {}): RequestHandler {
  const running = new Set<string>();
  return (req, res, next) => {
    const { userId } = getAuth(req);
    if (running.has(userId)) {
      res.set('Retry-After', '1');
      next(new AppError('RATE_LIMITED'));
      return;
    }
    running.add(userId);
    const calls: Promise<unknown>[] = [];
    providerCalls.set(res, calls);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      void settledOrCeiling(calls, ceilingMs).then(() => {
        providerCalls.delete(res);
        running.delete(userId);
      });
    };
    res.once('finish', release);
    res.once('close', release);
    next();
  };
}
