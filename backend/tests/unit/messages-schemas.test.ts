import { describe, expect, it } from 'vitest';
import {
  afterSeq,
  clientMessageId,
  listMessagesQuery,
  MAX_SEQ,
  messageBody,
  normalizeMessageBody,
  sendMessageBody,
} from '../../src/modules/messages/messages.schemas.js';

const V4 = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const V1 = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';

describe('normalizeMessageBody', () => {
  it.each([
    ['CRLF to LF', 'a\r\nb', 'a\nb'],
    ['lone CR to LF', 'a\rb', 'a\nb'],
    ['CR CR LF', 'a\r\r\nb', 'a\n\nb'],
    ['outer whitespace trimmed', ' \t\n hello \r\n ', 'hello'],
    ['inner whitespace kept', 'a  \n  b', 'a  \n  b'],
  ])('%s', (_case, raw, expected) => {
    expect(normalizeMessageBody(raw)).toBe(expected);
  });

  it('is idempotent', () => {
    const once = normalizeMessageBody('  x\r\ny\r ');
    expect(normalizeMessageBody(once)).toBe(once);
  });
});

describe('messageBody', () => {
  it('returns the normalized text', () => {
    expect(messageBody.parse('  Bonjour\r\nça va ?  ')).toBe('Bonjour\nça va ?');
  });

  it('counts code points: 2000 emoji pass, 2001 are refused', () => {
    expect(messageBody.safeParse('😀'.repeat(2000)).success).toBe(true);
    expect(messageBody.safeParse('😀'.repeat(2001)).success).toBe(false);
    expect(messageBody.safeParse('a'.repeat(2000)).success).toBe(true);
    expect(messageBody.safeParse('a'.repeat(2001)).success).toBe(false);
  });

  it('measures the length after trimming', () => {
    expect(messageBody.safeParse(`  ${'a'.repeat(2000)}  `).success).toBe(true);
  });

  it.each([
    ['empty', ''],
    ['spaces only', '   '],
    ['line breaks only', '\r\n\n\r'],
    ['NUL', 'a\u0000b'],
    ['a lone high surrogate', 'a\ud800b'],
    ['a lone low surrogate', 'a\udc00b'],
    ['a trailing high surrogate', 'ab\ud83d'],
    ['more than 8000 UTF-16 units', 'a'.repeat(8001)],
    ['a number', 42],
    ['null', null],
  ])('refuses %s', (_case, value) => {
    expect(messageBody.safeParse(value).success).toBe(false);
  });
});

describe('clientMessageId', () => {
  it('accepts a UUID v4 and lowercases it', () => {
    expect(clientMessageId.parse(V4.toUpperCase())).toBe(V4);
  });

  it.each([
    ['a UUID v1', V1],
    ['a UUID without dashes', V4.replaceAll('-', '')],
    ['a free string', 'message-1'],
    ['empty', ''],
  ])('refuses %s', (_case, value) => {
    expect(clientMessageId.safeParse(value).success).toBe(false);
  });
});

describe('sendMessageBody', () => {
  it('refuses senderId, seq or id once made strict (as validate() does)', () => {
    const strict = sendMessageBody.strict();
    expect(strict.safeParse({ clientMessageId: V4, body: 'x' }).success).toBe(true);
    for (const extra of [{ senderId: V4 }, { seq: 1 }, { id: V4 }, { conversationId: V4 }]) {
      expect(strict.safeParse({ clientMessageId: V4, body: 'x', ...extra }).success).toBe(false);
    }
  });
});

describe('afterSeq', () => {
  it.each([
    ['0', 0],
    ['150', 150],
    [String(MAX_SEQ), MAX_SEQ],
  ])('parses %s', (value, expected) => {
    expect(afterSeq.parse(value)).toBe(expected);
  });

  it.each(['', '-1', '+1', '1.0', '1.5', '01', '1e3', ' 1', 'abc', String(MAX_SEQ + 1), '99999999999'])(
    'refuses %j',
    (value) => {
      expect(afterSeq.safeParse(value).success).toBe(false);
    },
  );

  it('refuses a repeated parameter (array)', () => {
    expect(afterSeq.safeParse(['1', '2']).success).toBe(false);
  });
});

describe('listMessagesQuery', () => {
  const strict = listMessagesQuery.strict();

  it('defaults the limit to 20 and leaves cursor and afterSeq unset', () => {
    expect(strict.parse({})).toEqual({ limit: 20 });
  });

  it('accepts cursor or afterSeq alone', () => {
    expect(strict.parse({ afterSeq: '5' })).toEqual({ limit: 20, afterSeq: 5 });
    expect(strict.parse({ cursor: 'abc' })).toEqual({ limit: 20, cursor: 'abc' });
  });

  it('refuses cursor and afterSeq together, on the afterSeq path', () => {
    const result = strict.safeParse({ cursor: 'abc', afterSeq: '5' });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['afterSeq']]);
  });

  it('refuses unknown parameters', () => {
    expect(strict.safeParse({ before: '5' }).success).toBe(false);
  });
});
