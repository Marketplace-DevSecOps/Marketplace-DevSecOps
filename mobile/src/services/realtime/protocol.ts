import { z } from 'zod';
import { messageSchema, uuid } from '../../schemas/api';
import { ApiError, apiStatuses, httpError, type ApiCode, type ServiceMode } from '../errors';

const errorBody = z.object({ code: z.string().max(64), message: z.string().max(500),
  correlationId: z.string().regex(/^[A-Za-z0-9._-]{1,128}$/) });
const failure = z.strictObject({ ok: z.literal(false), error: errorBody,
  retryAfterSeconds: z.number().int().positive().max(86400).optional() });
const handshakeFailure = failure.omit({ ok: true });
const joined = z.strictObject({ conversationId: uuid, lastMessageSeq: z.number().int().min(0).max(2147483647) });
const left = z.strictObject({ conversationId: uuid });

export function socketFailure(raw: unknown, source: ServiceMode, now: number): ApiError {
  const parsed = handshakeFailure.safeParse(raw);
  if (!parsed.success || !Object.hasOwn(apiStatuses, parsed.data.error.code)) return new ApiError('invalid_response', { source });
  const { error, retryAfterSeconds } = parsed.data;
  return httpError(apiStatuses[error.code as ApiCode], { error }, {
    retryAfter: retryAfterSeconds === undefined ? undefined : String(retryAfterSeconds),
  }, now, source);
}
export function roomAck(raw: unknown, event: 'conversation:join' | 'conversation:leave', id: string, source: ServiceMode, now: number) {
  const failed = failure.safeParse(raw);
  if (failed.success) { const { ok: _, ...body } = failed.data; throw socketFailure(body, source, now); }
  const data = event === 'conversation:join' ? joined : left;
  const result = z.strictObject({ ok: z.literal(true), data }).safeParse(raw);
  if (!result.success || result.data.data.conversationId.toLowerCase() !== id) throw new ApiError('invalid_response', { source });
  return result.data.data;
}

export function messageAck(raw: unknown, expected: { conversationId: string; clientMessageId: string; body: string; senderId: string }, source: ServiceMode, now: number) {
  const failed = failure.safeParse(raw);
  if (failed.success) { const { ok: _, ...body } = failed.data; throw socketFailure(body, source, now); }
  const result = z.strictObject({ ok: z.literal(true), data: messageSchema }).safeParse(raw);
  if (!result.success || Object.entries(expected).some(([key, value]) => result.data.data[key as keyof typeof expected] !== value)) {
    throw new ApiError('invalid_response', { source });
  }
  return result.data.data;
}
