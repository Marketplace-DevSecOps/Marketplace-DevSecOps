import { describe, expect, it } from 'vitest';
import {
  createMessageQuota,
  MESSAGE_QUOTA_WINDOW_MS,
  MESSAGES_PER_CONVERSATION_PER_MINUTE,
  MESSAGES_PER_USER_PER_MINUTE,
} from '../../src/modules/messages/messages.quota.js';
import { MessagingRateLimitError } from '../../src/modules/realtime/messaging.socket.js';

/** A quota on a hand-driven clock. */
function quotaAt(start = 1_000_000) {
  const clock = { now: start };
  const quota = createMessageQuota({ now: () => clock.now });
  return { quota, clock };
}

/** The error thrown by `action`, which must be a MessagingRateLimitError. */
function rateLimited(action: () => void): MessagingRateLimitError {
  try {
    action();
  } catch (err) {
    if (err instanceof MessagingRateLimitError) return err;
    throw err;
  }
  throw new Error('expected a MessagingRateLimitError');
}

function repeat(times: number, action: () => void): void {
  for (let i = 0; i < times; i += 1) action();
}

describe('message quota', () => {
  it('uses the documented limits: 30 per user, 40 per conversation, per minute', () => {
    expect(MESSAGES_PER_USER_PER_MINUTE).toBe(30);
    expect(MESSAGES_PER_CONVERSATION_PER_MINUTE).toBe(40);
    expect(MESSAGE_QUOTA_WINDOW_MS).toBe(60_000);
  });

  it('allows 30 sends per user, then refuses the 31st with an integer Retry-After in 1..60', () => {
    const { quota } = quotaAt();
    repeat(30, () => quota.consumeUser('u1'));

    const err = rateLimited(() => quota.consumeUser('u1'));

    expect(err.code).toBe('RATE_LIMITED');
    expect(err.status).toBe(429);
    expect(Number.isInteger(err.retryAfterSeconds)).toBe(true);
    expect(err.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(err.retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it('computes Retry-After from the oldest send still in the window', () => {
    const { quota, clock } = quotaAt();
    repeat(30, () => quota.consumeUser('u1'));
    clock.now += 30_000;
    expect(rateLimited(() => quota.consumeUser('u1')).retryAfterSeconds).toBe(30);
    clock.now += 29_500;
    // 500 ms left: rounded up, never 0.
    expect(rateLimited(() => quota.consumeUser('u1')).retryAfterSeconds).toBe(1);
  });

  it('slides: each send leaves the window one minute after it was made', () => {
    const { quota, clock } = quotaAt();
    repeat(10, () => quota.consumeUser('u1'));
    clock.now += 30_000;
    repeat(20, () => quota.consumeUser('u1'));
    rateLimited(() => quota.consumeUser('u1'));

    // The first 10 leave the window; the 20 later ones are still counted.
    clock.now += 30_000;
    repeat(10, () => quota.consumeUser('u1'));
    expect(rateLimited(() => quota.consumeUser('u1')).retryAfterSeconds).toBe(30);

    clock.now += 30_000;
    repeat(20, () => quota.consumeUser('u1'));
  });

  it('does not count refused sends', () => {
    const { quota, clock } = quotaAt();
    repeat(30, () => quota.consumeUser('u1'));
    repeat(5, () => rateLimited(() => quota.consumeUser('u1')));
    clock.now += MESSAGE_QUOTA_WINDOW_MS;
    repeat(30, () => quota.consumeUser('u1'));
    expect(rateLimited(() => quota.consumeUser('u1')).code).toBe('RATE_LIMITED');
  });

  it('allows 40 sends per conversation, then refuses with RATE_LIMITED', () => {
    const { quota } = quotaAt();
    repeat(40, () => quota.consumeConversation('c1'));

    const err = rateLimited(() => quota.consumeConversation('c1'));

    expect(err.code).toBe('RATE_LIMITED');
    expect(err.retryAfterSeconds).toBe(60);
  });

  it('keeps users, conversations and the two kinds of key independent', () => {
    const { quota } = quotaAt();
    repeat(30, () => quota.consumeUser('same-id'));
    rateLimited(() => quota.consumeUser('same-id'));

    expect(() => quota.consumeUser('u2')).not.toThrow();
    // A conversation key with the same id is a separate budget.
    repeat(40, () => quota.consumeConversation('same-id'));
    rateLimited(() => quota.consumeConversation('same-id'));
    expect(() => quota.consumeConversation('c2')).not.toThrow();
  });

  it('accepts custom limits and window', () => {
    const clock = { now: 0 };
    const quota = createMessageQuota({ now: () => clock.now, perUser: 2, perConversation: 3, windowMs: 1000 });
    repeat(2, () => quota.consumeUser('u1'));
    expect(rateLimited(() => quota.consumeUser('u1')).retryAfterSeconds).toBe(1);
    repeat(3, () => quota.consumeConversation('c1'));
    rateLimited(() => quota.consumeConversation('c1'));
    clock.now = 1000;
    repeat(2, () => quota.consumeUser('u1'));
  });

  it('keeps working across sweeps of expired keys', () => {
    const { quota, clock } = quotaAt();
    // Many one-shot keys, then past the window so the periodic sweep drops them.
    for (let i = 0; i < 1500; i += 1) quota.consumeConversation(`c${String(i)}`);
    repeat(30, () => quota.consumeUser('u1'));
    clock.now += MESSAGE_QUOTA_WINDOW_MS;
    for (let i = 0; i < 1500; i += 1) quota.consumeConversation(`d${String(i)}`);
    repeat(30, () => quota.consumeUser('u1'));
    expect(rateLimited(() => quota.consumeUser('u1')).code).toBe('RATE_LIMITED');
  });
});
