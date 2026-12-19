import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ApiError } from './api';
import { messageAcknowledgementSchema, parseRealtimeAck } from './realtime';

const payload = { id: 'message-id' };
const payloadSchema = z.strictObject({ id: z.string() });

describe('Socket.IO acknowledgement contract', () => {
  it('accepts only the declared successful payload', () => {
    expect(parseRealtimeAck({ ok: true, data: payload }, payloadSchema)).toEqual(payload);
    expect(() => parseRealtimeAck({ ok: true, data: payload, extra: true }, payloadSchema)).toThrow('réponse de messagerie est invalide');

    const expected = {
      id: '9d2e4c61-3a5b-4f7c-8e9d-1a2b3c4d5e6f', conversationId: '0b6e2f8a-1c3d-4e5f-8a9b-0c1d2e3f4a5b',
      senderId: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e', body: 'Bonjour', clientMessageId: '2b6e2f8a-1c3d-4e5f-8a9b-0c1d2e3f4a5b',
      seq: 1, createdAt: '2026-01-01T12:00:00.000Z',
    };
    const expectedSchema = messageAcknowledgementSchema({ conversationId: expected.conversationId, clientMessageId: expected.clientMessageId, senderId: expected.senderId, body: ' Bonjour\r\n' });
    expect(parseRealtimeAck({ ok: true, data: expected }, expectedSchema)).toEqual(expected);
    expect(() => parseRealtimeAck({ ok: true, data: { ...expected, senderId: '2b6e2f8a-1c3d-4e5f-8a9b-0c1d2e3f4a5b' } }, expectedSchema)).toThrow('réponse de messagerie est invalide');
  });

  it('keeps the stable rate-limit code, retry delay, and correlation reference', () => {
    let caught: unknown;
    try {
      parseRealtimeAck({
        ok: false,
        error: { code: 'RATE_LIMITED', message: 'neutral server text', correlationId: 'req-123' },
        retryAfterSeconds: 12,
      }, payloadSchema);
    } catch (error) { caught = error; }

    expect(caught).toBeInstanceOf(ApiError);
    expect(caught).toMatchObject({ status: 429, code: 'RATE_LIMITED', requestId: 'req-123', retryAfter: 12 });
    expect((caught as Error).message).toContain('12 secondes');
    expect((caught as Error).message).not.toContain('neutral server text');
  });

  it('rejects unknown error codes and malformed support metadata', () => {
    expect(() => parseRealtimeAck({ ok: false, error: { code: 'PRIVATE_ERROR', message: 'secret', correlationId: 'x' } }, payloadSchema)).toThrow('réponse de messagerie est invalide');
    expect(() => parseRealtimeAck({ ok: false, error: { code: 'NOT_FOUND', message: 'missing', correlationId: 'x' }, retryAfterSeconds: 0 }, payloadSchema)).toThrow('réponse de messagerie est invalide');
  });
});
