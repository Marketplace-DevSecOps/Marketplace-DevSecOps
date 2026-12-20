import { io, type Socket } from 'socket.io-client';
import { z } from 'zod';
import { messageSchema } from '../domain';
import { ApiError, getAccessToken } from './api';

const joinAck = z.strictObject({ conversationId: z.uuid(), lastMessageSeq: z.number().int().min(0).max(2147483647) });
const leaveAck = z.strictObject({ conversationId: z.uuid() });
const errorCodes = z.enum([
  'BAD_REQUEST', 'VALIDATION_ERROR', 'MALFORMED_JSON', 'UNAUTHORIZED', 'INVALID_CREDENTIALS',
  'FORBIDDEN', 'CORS_FORBIDDEN', 'NOT_FOUND', 'CONFLICT', 'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE', 'RATE_LIMITED', 'INTERNAL_ERROR', 'SERVICE_UNAVAILABLE',
]);
const ackEnvelope = <T extends z.ZodType>(data: T) => z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), data }),
  z.strictObject({ ok: z.literal(false), error: z.strictObject({ code: errorCodes, message: z.string().max(256), correlationId: z.string().regex(/^[A-Za-z0-9._-]{1,128}$/) }), retryAfterSeconds: z.number().int().positive().max(86400).optional() }),
]);

function statusForCode(code: z.infer<typeof errorCodes>): number {
  if (code === 'UNAUTHORIZED' || code === 'INVALID_CREDENTIALS') return 401;
  if (code === 'FORBIDDEN' || code === 'CORS_FORBIDDEN') return 403;
  if (code === 'NOT_FOUND') return 404;
  if (code === 'CONFLICT') return 409;
  if (code === 'PAYLOAD_TOO_LARGE') return 413;
  if (code === 'UNSUPPORTED_MEDIA_TYPE') return 415;
  if (code === 'RATE_LIMITED') return 429;
  if (code === 'SERVICE_UNAVAILABLE') return 503;
  if (code === 'INTERNAL_ERROR') return 500;
  return 400;
}

/** Validate the shared Web/mobile acknowledgement contract and preserve safe support metadata. */
export function parseRealtimeAck<T>(raw: unknown, schema: z.ZodType<T>): T {
  const parsed = ackEnvelope(schema).safeParse(raw);
  if (!parsed.success) throw new Error('La réponse de messagerie est invalide.');
  if (!parsed.data.ok) {
    const { code, correlationId } = parsed.data.error;
    if (parsed.data.retryAfterSeconds !== undefined && code !== 'RATE_LIMITED') {
      throw new Error('La réponse de messagerie est invalide.');
    }
    throw new ApiError(statusForCode(code), code, correlationId, parsed.data.retryAfterSeconds);
  }
  return parsed.data.data;
}

export function messageAcknowledgementSchema(expected: {
  conversationId: string; clientMessageId: string; body: string; senderId?: string;
}) {
  const normalizedBody = expected.body.replace(/\r\n?/g, '\n').trim();
  return messageSchema.refine((message) => message.conversationId === expected.conversationId
    && message.clientMessageId === expected.clientMessageId
    && message.body === normalizedBody
    && (!expected.senderId || message.senderId === expected.senderId));
}
export function createRealtimeSocket(): Socket {
  const token = getAccessToken();
  if (!token) throw new Error('La session doit être ouverte avant la messagerie.');
  const raw = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error('Configuration API invalide.'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  const allowLocal = import.meta.env.DEV || import.meta.env.VITE_ALLOW_LOCAL_HTTP === 'true';
  if (url.username || url.password || url.search || url.hash || url.pathname.replace(/\/$/, '') !== '/api/v1' || (url.protocol !== 'https:' && !(allowLocal && local && url.protocol === 'http:'))) throw new Error('Configuration API invalide.');
  return io(url.origin, { path: '/socket.io', auth: { accessToken: token }, autoConnect: false, forceNew: true, multiplex: false, reconnection: false, retries: 0, withCredentials: false, timeout: 10000 });
}

function emitAck<T>(socket: Socket, event: string, payload: unknown, schema: z.ZodType<T>): Promise<T> {
  if (!socket.connected) return Promise.reject(new Error('La messagerie est hors connexion.'));
  return new Promise((resolve, reject) => {
    socket.timeout(10000).emit(event, payload, (timeout: Error | null, response: unknown) => {
      if (timeout) { reject(new Error('Le serveur n’a pas confirmé l’opération.')); return; }
      try { resolve(parseRealtimeAck(response, schema)); }
      catch (error) { reject(error); }
    });
  });
}

export const realtime = {
  join(socket: Socket, conversationId: string) { return emitAck(socket, 'conversation:join', { conversationId }, joinAck.refine(data => data.conversationId === conversationId)); },
  leave(socket: Socket, conversationId: string) { return emitAck(socket, 'conversation:leave', { conversationId }, leaveAck.refine(data => data.conversationId === conversationId)); },
  send(socket: Socket, conversationId: string, body: string, clientMessageId: string = crypto.randomUUID(), senderId?: string) {
    const expected = messageAcknowledgementSchema({ conversationId, clientMessageId, body, senderId });
    return emitAck(socket, 'message:send', { conversationId, clientMessageId, body }, expected);
  },
  parseMessage(value: unknown) { return messageSchema.safeParse(value); },
};
