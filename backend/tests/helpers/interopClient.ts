// Test-only protocol probe. This is not Hanane's application or an authentication client.
import { z } from 'zod';
import { mobileMessageSchema } from './messaging.js';

export type CanonicalMessage = z.output<typeof mobileMessageSchema>;
type HistoryQuery = { afterSeq?: number; cursor?: string; limit: number };
export interface ProbeSocket {
  connected: boolean;
  on(event: 'message:created' | 'disconnect', listener: (value: unknown) => void): unknown;
  off(event: 'message:created' | 'disconnect', listener: (value: unknown) => void): unknown;
  emit(event: string, payload: unknown, ack: (value: unknown) => void): unknown;
  disconnect(): unknown;
}
const uuid = z.uuid({ version: 'v4' }).transform(value => value.toLowerCase());
const failure = z.object({ ok: z.literal(false), error: z.object({ code: z.string(), correlationId: z.string() }) });
const pageSchema = z.strictObject({ items: z.array(mobileMessageSchema).max(100), nextCursor: z.string().min(1).max(512).nullable() });
const joinSchema = z.strictObject({ ok: z.literal(true), data: z.strictObject({ conversationId: uuid,
  lastMessageSeq: z.number().int().min(0).max(2147483647) }) });
const leaveSchema = z.strictObject({ ok: z.literal(true), data: z.strictObject({ conversationId: uuid }) });
const sentSchema = z.strictObject({ ok: z.literal(true), data: mobileMessageSchema });
export class ProbeError extends Error {
  constructor(readonly code: string) { super('Protocol probe operation failed: ' + code); }
}

/** One visible conversation, memory only, no offline send queue or automatic mutation retry. */
export function createInteropClient({ socket, userId, load, pageSize = 2 }: {
  socket: ProbeSocket; userId: string;
  load: (id: string, query: HistoryQuery, signal: AbortSignal) => Promise<unknown>;
  pageSize?: number;
}) {
  let generation = 0; let disposed = false; let id: string | null = null; let room: string | null = null;
  const confirmed = new Map<number, CanonicalMessage>(); let synchronized = false; let error: string | null = null;
  let read: AbortController | null = null; let navigation = Promise.resolve();
  const cancellations = new Set<() => void>();
  const contiguous = () => { let seq = 0; while (confirmed.has(seq + 1)) seq++; return seq; };
  const current = (version: number) => !disposed && version === generation;
  function merge(value: unknown) {
    const result = mobileMessageSchema.safeParse(value);
    if (!result.success || result.data.conversationId !== id) throw new ProbeError('INVALID_RESPONSE');
    const m = result.data;
    const equal = (other: CanonicalMessage) => (Object.keys(m) as (keyof CanonicalMessage)[]).every(key => other[key] === m[key]);
    for (const other of confirmed.values()) if ((other.seq === m.seq || other.id === m.id
      || (other.senderId === m.senderId && other.clientMessageId === m.clientMessageId)) && !equal(other)) throw new ProbeError('INVALID_RESPONSE');
    confirmed.set(m.seq, m);
    if (contiguous() < Math.max(...confirmed.keys(), 0)) synchronized = false;
    return m;
  }
  function clear(cancelAcks = true) { generation++; read?.abort(); read = null; id = null; confirmed.clear(); synchronized = false; error = null;
    if (cancelAcks) cancellations.forEach(cancel => cancel()); }
  function acknowledge(event: string, payload: unknown): Promise<unknown> {
    if (disposed || !socket.connected) return Promise.reject(new ProbeError('OFFLINE'));
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (value?: unknown, failureCode?: string) => {
        if (settled) return; settled = true; clearTimeout(timer); cancellations.delete(cancel);
        if (failureCode) reject(new ProbeError(failureCode)); else resolve(value);
      };
      const cancel = () => finish(undefined, 'CANCELLED');
      const timer = setTimeout(() => finish(undefined, 'TIMEOUT'), 3000); cancellations.add(cancel);
      try { socket.emit(event, payload, raw => {
        const failed = failure.safeParse(raw);
        if (failed.success) finish(undefined, failed.data.error.code); else finish(raw);
      }); } catch { finish(undefined, 'NETWORK'); }
    });
  }
  async function recover(target = 0) {
    if (!id || disposed || !socket.connected) throw new ProbeError('OFFLINE');
    const version = generation; const conversationId = id; let previous = contiguous(); const start = previous;
    const controller = new AbortController(); read?.abort(); read = controller;
    const cursors = new Set<string>(); let cursor: string | undefined; synchronized = false;
    for (let page = 0; page < 100; page++) {
      const raw = await load(conversationId, cursor === undefined ? { afterSeq: start, limit: pageSize } : { cursor, limit: pageSize }, controller.signal);
      if (!current(version) || controller.signal.aborted) return;
      const result = pageSchema.safeParse(raw);
      if (!result.success || result.data.items.length > pageSize) throw new ProbeError('INVALID_RESPONSE');
      for (const message of result.data.items) { if (message.seq !== previous + 1) throw new ProbeError('INVALID_RESPONSE'); previous = message.seq; merge(message); }
      const next = result.data.nextCursor;
      if (next === null) {
        if (contiguous() < target || contiguous() < Math.max(...confirmed.keys(), 0)) throw new ProbeError('HISTORY_GAP');
        synchronized = socket.connected && room === conversationId; error = null; return;
      }
      if (result.data.items.length === 0 || cursors.has(next)) throw new ProbeError('INVALID_RESPONSE');
      cursors.add(next); cursor = next;
    }
    throw new ProbeError('PAGE_BUDGET');
  }
  const receive = (value: unknown) => {
    if (disposed || !id) return;
    const parsed = mobileMessageSchema.safeParse(value);
    if (parsed.success && parsed.data.conversationId !== id) return;
    try { merge(value); } catch { error = 'INVALID_RESPONSE'; synchronized = false; }
  };
  const disconnected = () => { generation++; read?.abort(); room = null; synchronized = false; cancellations.forEach(cancel => cancel()); };
  socket.on('message:created', receive); socket.on('disconnect', disconnected);
  return {
    snapshot: () => ({ conversationId: id, messages: [...confirmed.values()].sort((a, b) => a.seq - b.seq).map(m => ({ ...m })),
      contiguousSeq: contiguous(), synchronized, error }),
    select(conversationId: string) {
      // A join already sent may still succeed. Keep its ACK in the serial navigation
      // chain so the next selection can leave that server room before joining another.
      const next = uuid.parse(conversationId); clear(false); const version = generation;
      const operation = navigation.catch(() => undefined).then(async () => {
        if (!current(version)) return;
        if (room) { const old = room; const left = leaveSchema.safeParse(await acknowledge('conversation:leave', { conversationId: old }));
          if (!left.success || left.data.data.conversationId !== old) throw new ProbeError('INVALID_RESPONSE'); room = null; }
        if (!current(version)) return; id = next;
        const result = joinSchema.safeParse(await acknowledge('conversation:join', { conversationId: next }));
        if (!result.success || result.data.data.conversationId !== next) throw new ProbeError('INVALID_RESPONSE');
        room = next; if (!current(version)) return; await recover(result.data.data.lastMessageSeq);
      }).catch((cause: unknown) => { if (current(version)) { id = null; confirmed.clear(); synchronized = false; error = cause instanceof ProbeError ? cause.code : 'NETWORK'; } throw cause; });
      navigation = operation; return operation;
    },
    recover,
    async resume() {
      if (!id || disposed || !socket.connected) throw new ProbeError('OFFLINE');
      const conversationId = id; const version = ++generation; read?.abort(); synchronized = false;
      const result = joinSchema.safeParse(await acknowledge('conversation:join', { conversationId }));
      if (!current(version)) return;
      if (!result.success || result.data.data.conversationId !== conversationId) throw new ProbeError('INVALID_RESPONSE');
      room = conversationId; await recover(result.data.data.lastMessageSeq);
    },
    async send(clientMessageId: string, rawBody: string) {
      if (!id || room !== id || disposed) throw new ProbeError('NO_CONVERSATION');
      const key = uuid.parse(clientMessageId); const body = rawBody.replace(/\r\n?/g, '\n').trim();
      if ([...body].length < 1 || [...body].length > 2000 || body.includes('\u0000') || /[\uD800-\uDFFF]/u.test(body)) throw new ProbeError('VALIDATION_ERROR');
      const conversationId = id; const version = generation;
      const payload = { conversationId, clientMessageId: key, body };
      if (Buffer.byteLength(JSON.stringify(payload), 'utf8') > 8192) throw new ProbeError('PAYLOAD_TOO_LARGE');
      const result = sentSchema.safeParse(await acknowledge('message:send', payload));
      if (!current(version)) throw new ProbeError('CANCELLED');
      if (!result.success || result.data.data.senderId !== userId || result.data.data.clientMessageId !== key
        || result.data.data.body !== body || result.data.data.conversationId !== conversationId) throw new ProbeError('INVALID_RESPONSE');
      return merge(result.data.data);
    },
    dispose() { if (disposed) return; clear(); disposed = true; room = null;
      socket.off('message:created', receive); socket.off('disconnect', disconnected); socket.disconnect(); },
  };
}
