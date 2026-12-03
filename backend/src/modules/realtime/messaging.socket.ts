import { randomUUID } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import { ERROR_CATALOGUE, type ErrorBody } from '../../contracts/errors.js';
import { AppError } from '../../middlewares/errors.js';
import type { SessionEvents } from '../auth/session-events.js';
import type { SessionsService } from '../auth/sessions.service.js';
import type { AccessTokenClaims, AccessTokenService } from '../auth/tokens.js';

const uuid = z.string().uuid().refine((id) => id[14] === '4').transform((id) => id.toLowerCase());
const conversationInput = z.strictObject({ conversationId: uuid });
const persistable = (text: string) => !text.includes('\u0000') && !/[\uD800-\uDFFF]/u.test(text);
const body = z.string().max(8000).transform((text) => text.replace(/\r\n?/g, '\n').trim())
  .refine((text) => [...text].length >= 1 && [...text].length <= 2000 && persistable(text));
const sendInput = conversationInput.extend({ clientMessageId: uuid, body });
const messageSchema = z.strictObject({
  id: uuid, conversationId: uuid, senderId: uuid, clientMessageId: uuid,
  body: z.string().refine((text) => text.trim().length > 0 && [...text].length <= 2000 && persistable(text)
    && text === text.replace(/\r\n?/g, '\n').trim()),
  seq: z.number().int().min(1).max(2147483647), createdAt: z.iso.datetime({ precision: 3 }),
});
export type Message = z.output<typeof messageSchema>;
export type CommittedMessage = { message: Message; created: boolean };
function committedDto(value: unknown): Message {
  const parsed = messageSchema.safeParse(value);
  if (!parsed.success) throw new AppError('INTERNAL_ERROR');
  return parsed.data;
}
/** Integration boundary ONLY. No implementation or persistence fallback is supplied.
 * Mohamed's REST and Socket.IO adapters must use these SAME application services.
 */
export interface MessagingDependencies {
  requireParticipant(userId: string, conversationId: string): Promise<{ lastMessageSeq: number }>;
  consumeSendAttempt(userId: string): Promise<void>;
  send(input: { senderId: string; conversationId: string; clientMessageId: string; body: string }): Promise<CommittedMessage>;
}
export class MessagingRateLimitError extends AppError {
  constructor(readonly retryAfterSeconds: number) { super('RATE_LIMITED'); }
}
type Failure = { ok: false; error: ErrorBody['error']; retryAfterSeconds?: number };
export type SocketAck = { ok: true; data: unknown } | Failure;
type Binding = AccessTokenClaims & { token: string; invalid: boolean };
type Dependencies = {
  tokens: Pick<AccessTokenService, 'verify'>;
  sessions: Pick<SessionsService, 'findActiveSession'>;
  sessionEvents: SessionEvents;
  messaging: MessagingDependencies;
  allowedOrigins: readonly string[];
};
const roomFor = (id: string) => 'conversation:' + id;
const engineKeys = new Set(['EIO', 'transport', 't', 'sid', 'b64', 'j']);
export function realtimeRequestBaseUrl(environment: NodeJS.ProcessEnv = process.env): string {
  const requestBaseUrl = environment.REALTIME_REQUEST_BASE_URL ?? 'https://socket.invalid';
  if (new URL(requestBaseUrl).protocol !== 'https:') {
    throw new Error('REALTIME_REQUEST_BASE_URL must use HTTPS');
  }
  return requestBaseUrl;
}
const requestBaseUrl = realtimeRequestBaseUrl();

/** Shared transport mounted by createRealtime with the actual messaging services. */
export function attachMessagingSocket(httpServer: HttpServer, deps: Dependencies) {
  if (!deps.messaging || ['requireParticipant', 'consumeSendAttempt', 'send'].some(
    (key) => typeof deps.messaging[key as keyof MessagingDependencies] !== 'function',
  )) throw new Error('Messaging application services are required; Socket.IO was not mounted');
  const bindings = new Map<Socket, Binding>();
  const io = new Server(httpServer, {
    path: '/socket.io', serveClient: false, maxHttpBufferSize: 8192,
    cors: { origin: [...deps.allowedOrigins], methods: ['GET', 'POST'], credentials: false },
    allowRequest(req, callback) {
      const url = new URL(req.url ?? '/', requestBaseUrl);
      const origin = req.headers.origin;
      callback(null, [...url.searchParams.keys()].every((key) => engineKeys.has(key))
        && (origin === undefined || deps.allowedOrigins.includes(origin)));
    },
  });
  function failure(error: unknown): Failure {
    const code = error instanceof AppError ? error.code : error instanceof z.ZodError ? 'VALIDATION_ERROR' : 'INTERNAL_ERROR';
    return { ok: false, error: { code, message: ERROR_CATALOGUE[code].message, correlationId: randomUUID() },
      ...(error instanceof MessagingRateLimitError && Number.isSafeInteger(error.retryAfterSeconds)
        && error.retryAfterSeconds > 0 ? { retryAfterSeconds: error.retryAfterSeconds } : {}) };
  }
  const unauthorized = () => new AppError('UNAUTHORIZED');
  async function authenticate(socket: Socket) {
    const binding = bindings.get(socket);
    if (!binding || binding.invalid) throw unauthorized();
    let claims: AccessTokenClaims;
    try { claims = await deps.tokens.verify(binding.token); } catch { throw unauthorized(); }
    if (claims.userId !== binding.userId || claims.sessionId !== binding.sessionId
      || !(await deps.sessions.findActiveSession(claims.sessionId, claims.userId)) || binding.invalid) throw unauthorized();
    return binding;
  }
  async function participant(socket: Socket, id: string) {
    const identity = await authenticate(socket);
    const state = await deps.messaging.requireParticipant(identity.userId, id);
    await authenticate(socket);
    if (!socket.connected) throw unauthorized();
    const parsed = z.strictObject({ lastMessageSeq: z.number().int().min(0).max(2147483647) }).safeParse(state);
    if (!parsed.success) throw new AppError('INTERNAL_ERROR');
    return parsed.data;
  }
  io.use((socket, next) => {
    void (async () => {
      try {
        if (Object.keys(socket.handshake.query).some((key) => !engineKeys.has(key))
          || socket.handshake.headers.authorization !== undefined) throw unauthorized();
        const auth = z.strictObject({ accessToken: z.string().min(1).max(4096) }).safeParse(socket.handshake.auth);
        if (!auth.success) throw unauthorized();
        const origin = socket.handshake.headers.origin;
        if (origin !== undefined && !deps.allowedOrigins.includes(origin)) throw new AppError('CORS_FORBIDDEN');
        let claims: AccessTokenClaims;
        try { claims = await deps.tokens.verify(auth.data.accessToken); } catch { throw unauthorized(); }
        bindings.set(socket, { ...claims, token: auth.data.accessToken, invalid: false });
        await authenticate(socket);
        next();
      } catch (error) {
        bindings.delete(socket);
        const result = failure(error);
        next(Object.assign(new Error(result.error.message), { data: { error: result.error } }));
      }
    })();
  });
  const unsubscribe = deps.sessionEvents.onRevoked((event) => {
    for (const [socket, binding] of bindings) if (event.sessionIds.includes(binding.sessionId)) {
      binding.invalid = true;
      socket.disconnect(true);
    }
  });
  /** Called after commit by either adapter; duplicates must have created=false. */
  async function publishCommitted(receipt: CommittedMessage) {
    if (typeof receipt.created !== 'boolean') throw new AppError('INTERNAL_ERROR');
    const message = committedDto(receipt.message);
    if (!receipt.created) return;
    const room = roomFor(message.conversationId);
    const ids = [...(io.sockets.adapter.rooms.get(room) ?? [])];
    await Promise.all(ids.map(async (id) => {
      const recipient = io.sockets.sockets.get(id);
      if (!recipient) return;
      try {
        await participant(recipient, message.conversationId);
        if (recipient.connected && recipient.rooms.has(room)) recipient.emit('message:created', message);
      } catch {
        // Fail closed for this recipient, without leaking content or stopping other deliveries.
        await recipient.leave(room);
      }
    }));
  }
  io.on('connection', (socket) => {
    socket.on('disconnect', () => { bindings.delete(socket); });
    // Serializes join/leave/send on one socket; no transparent mutation retries.
    let tail = Promise.resolve();
    let queued = 0;
    const handle = (name: string, action: (payload: unknown) => Promise<unknown>) => {
      socket.on(name, (...args: unknown[]) => {
        const ack = args[1];
        if (args.length !== 2 || typeof ack !== 'function') return;
        if (queued >= 16) { ack(failure(new MessagingRateLimitError(1))); return; }
        queued++;
        const run = async () => {
          let result: SocketAck;
          try { result = { ok: true, data: await action(args[0]) }; }
          catch (error) { result = failure(error); }
          try { if (socket.connected) ack(result); } finally { queued--; }
        };
        tail = tail.then(run).catch(() => { /* An ack failure must not break the queue. */ });
      });
    };
    handle('conversation:join', async (payload) => {
      const { conversationId } = conversationInput.parse(payload);
      const state = await participant(socket, conversationId);
      if (!socket.rooms.has(roomFor(conversationId)) && socket.rooms.size >= 33) throw new MessagingRateLimitError(1);
      await socket.join(roomFor(conversationId));
      // A revocation during join cannot reinstall an unauthorized subscription.
      try { await participant(socket, conversationId); }
      catch (error) { await socket.leave(roomFor(conversationId)); throw error; }
      return { conversationId, lastMessageSeq: state.lastMessageSeq };
    });
    handle('conversation:leave', async (payload) => {
      const { conversationId } = conversationInput.parse(payload);
      await participant(socket, conversationId);
      await socket.leave(roomFor(conversationId));
      return { conversationId };
    });
    handle('message:send', async (payload) => {
      const parsed = sendInput.parse(payload);
      if (Buffer.byteLength(JSON.stringify(payload), 'utf8') > 8192) throw new AppError('PAYLOAD_TOO_LARGE');
      const identity = await authenticate(socket);
      await participant(socket, parsed.conversationId);
      await deps.messaging.consumeSendAttempt(identity.userId);
      const receipt = await deps.messaging.send({ ...parsed, senderId: identity.userId });
      const message = committedDto(receipt.message);
      if (message.senderId !== identity.userId || message.conversationId !== parsed.conversationId
        || message.clientMessageId !== parsed.clientMessageId || message.body !== parsed.body) throw new AppError('INTERNAL_ERROR');
      await publishCommitted(receipt);
      await participant(socket, parsed.conversationId);
      return message;
    });
  });
  // Periodic expiry/account checks complement mandatory per-operation/per-recipient checks.
  const checking = new Set<Socket>();
  const timer = setInterval(() => {
    for (const socket of io.sockets.sockets.values()) {
      if (checking.has(socket)) continue;
      checking.add(socket);
      void authenticate(socket).catch(() => socket.disconnect(true)).finally(() => checking.delete(socket));
    }
  }, 1000);
  timer.unref();
  return { io, publishCommitted, async close() {
    clearInterval(timer); unsubscribe();
    await new Promise<void>((resolve) => io.close(() => resolve()));
    bindings.clear();
  } };
}
