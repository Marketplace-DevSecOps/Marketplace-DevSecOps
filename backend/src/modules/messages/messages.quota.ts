import { MessagingRateLimitError } from '../realtime/messaging.socket.js';

/**
 * Send quotas shared by REST and Socket.IO (replays included): a sliding
 * one-minute log per user and per conversation (both participants together).
 * In-process store: several instances would need a shared store (Phase 7).
 */

export const MESSAGES_PER_USER_PER_MINUTE = 30;
export const MESSAGES_PER_CONVERSATION_PER_MINUTE = 40;
export const MESSAGE_QUOTA_WINDOW_MS = 60_000;
/** Calls between two sweeps of the keys whose window is over. */
const SWEEP_EVERY = 1000;

export interface MessageQuotaOptions {
  now?: () => number;
  perUser?: number;
  perConversation?: number;
  windowMs?: number;
  /** Scales the default limits (QUOTA_MULTIPLIER); explicit perUser/perConversation win. */
  multiplier?: number;
}

export interface MessageQuota {
  /** Counts one send attempt of `userId`; throws MessagingRateLimitError (429) beyond the limit. */
  consumeUser(userId: string): void;
  /** Counts one send in `conversationId`; throws MessagingRateLimitError (429) beyond the limit. */
  consumeConversation(conversationId: string): void;
}

export function createMessageQuota({
  now = Date.now,
  multiplier = 1,
  perUser = MESSAGES_PER_USER_PER_MINUTE * multiplier,
  perConversation = MESSAGES_PER_CONVERSATION_PER_MINUTE * multiplier,
  windowMs = MESSAGE_QUOTA_WINDOW_MS,
}: MessageQuotaOptions = {}): MessageQuota {
  const log = new Map<string, number[]>();
  let calls = 0;

  function sweep(at: number): void {
    for (const [key, times] of log) {
      const newest = times.at(-1);
      if (newest === undefined || newest <= at - windowMs) log.delete(key);
    }
  }

  function consume(key: string, limit: number): void {
    const at = now();
    calls += 1;
    if (calls % SWEEP_EVERY === 0) sweep(at);
    const times = (log.get(key) ?? []).filter((time) => time > at - windowMs);
    log.set(key, times);
    const oldest = times[0];
    if (times.length >= limit && oldest !== undefined) {
      throw new MessagingRateLimitError(Math.max(1, Math.ceil((oldest + windowMs - at) / 1000)));
    }
    times.push(at);
  }

  return {
    consumeUser(userId) {
      consume(`u:${userId}`, perUser);
    },
    consumeConversation(conversationId) {
      consume(`c:${conversationId}`, perConversation);
    },
  };
}
