import { describe, expect, it } from 'vitest';
import type { Message } from '../domain';
import { contiguousSeq, mergeMessages, resumeHistory } from './messageHistory';

const message = (seq: number, senderId = 'A'): Message => ({ id: String(seq), seq, senderId,
  conversationId: 'conversation', clientMessageId: 'same-key', body: `Fictitious ${seq}`, createdAt: '2026-12-19T12:00:00Z' });

describe('shared messaging history integration', () => {
  it('keeps messages from different senders with the same client key and refuses conflicting canonical data', () => {
    const messages = mergeMessages([message(1)], [message(2, 'B'), message(1)], 'conversation');
    expect(messages).toHaveLength(2);
    expect(() => mergeMessages(messages, [{ ...message(1), body: 'changed' }], 'conversation')).toThrow();
    expect(() => mergeMessages([], [message(1)], 'other')).toThrow();
  });
  it('resumes after the contiguous prefix and paginates without combining afterSeq and cursor', async () => {
    let current = [message(1), message(3, 'C')];
    const queries: unknown[] = [];
    await resumeHistory({ current: () => current, target: 4, signal: new AbortController().signal,
      load: async (afterSeq, cursor) => { queries.push({ afterSeq, cursor });
        return cursor ? { items: [message(4, 'D')], nextCursor: null } : { items: [message(2, 'B')], nextCursor: 'opaque' }; },
      merge: page => { current = mergeMessages(current, page.items, 'conversation'); } });
    expect(queries).toEqual([{ afterSeq: 1, cursor: undefined }, { afterSeq: undefined, cursor: 'opaque' }]);
    expect(contiguousSeq(current)).toBe(4);
  });
  it('refuses to report synchronization if the server ends the history with a gap', async () => {
    await expect(resumeHistory({ current: () => [message(1), message(3, 'C')], target: 3,
      signal: new AbortController().signal, load: async () => ({ items: [], nextCursor: null }), merge: () => {} })).rejects.toThrow('incomplet');
  });
});
