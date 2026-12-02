import { io, type Socket } from 'socket.io-client';
import { z } from 'zod';
import { messageSchema } from '../domain';
import { getAccessToken } from './api';

const joinAck = z.strictObject({ conversationId: z.uuid(), lastMessageSeq: z.number().int().min(0).max(2147483647) });
const leaveAck = z.strictObject({ conversationId: z.uuid() });
const ackEnvelope = <T extends z.ZodType>(data: T) => z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), data }),
  z.strictObject({ ok: z.literal(false), error: z.object({ code: z.string().max(64), message: z.string().max(256), correlationId: z.string().max(128) }).passthrough(), retryAfterSeconds: z.number().int().positive().optional() }),
]);
export function createRealtimeSocket(): Socket {
  const token = getAccessToken();
  if (!token) throw new Error('La session doit être ouverte avant la messagerie.');
  const raw = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error('Configuration API invalide.'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || url.pathname.replace(/\/$/, '') !== '/api/v1' || (url.protocol !== 'https:' && !(import.meta.env.DEV && local && url.protocol === 'http:'))) throw new Error('Configuration API invalide.');
  return io(url.origin, { path: '/socket.io', auth: { accessToken: token }, autoConnect: false, forceNew: true, multiplex: false, reconnection: false, retries: 0, withCredentials: false, timeout: 10000 });
}

function emitAck<T>(socket: Socket, event: string, payload: unknown, schema: z.ZodType<T>): Promise<T> {
  if (!socket.connected) return Promise.reject(new Error('La messagerie est hors connexion.'));
  return new Promise((resolve, reject) => {
    socket.timeout(10000).emit(event, payload, (timeout: Error | null, response: unknown) => {
      if (timeout) { reject(new Error('Le serveur n’a pas confirmé l’opération.')); return; }
      const parsed = ackEnvelope(schema).safeParse(response);
      if (!parsed.success) { reject(new Error('La réponse de messagerie est invalide.')); return; }
      const result = parsed.data as { ok: boolean; data?: T; error?: { message: string } };
      if (!result.ok) { reject(new Error(result.error?.message || 'La messagerie a refusé l’opération.')); return; }
      resolve(result.data as T);
    });
  });
}

export const realtime = {
  join(socket: Socket, conversationId: string) { return emitAck(socket, 'conversation:join', { conversationId }, joinAck); },
  leave(socket: Socket, conversationId: string) { return emitAck(socket, 'conversation:leave', { conversationId }, leaveAck); },
  send(socket: Socket, conversationId: string, body: string, clientMessageId: string = crypto.randomUUID()) {
    return emitAck(socket, 'message:send', { conversationId, clientMessageId, body }, messageSchema);
  },
  parseMessage(value: unknown) { return messageSchema.safeParse(value); },
};
