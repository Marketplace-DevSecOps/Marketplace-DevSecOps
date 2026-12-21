import { input, messageSchema, pageSchema, sendMessageInput, type MessageDto, type MessagesQuery, type Page } from '../../schemas/api';
import { utf8Size } from '../../services/encoding';
import { ApiError, type ServiceMode } from '../../services/errors';
import type { RealtimeManager } from '../../services/realtime/realtimeManager';

export type MessageRow = { key: string; body: string; status: 'pending' | 'confirmed' | 'failed';
  createdAt?: string; seq: number | null; senderId: string; clientMessageId: string; error?: ApiError };
type Pending = { clientMessageId: string; body: string; status: 'pending' | 'failed'; error?: ApiError };
type Dependencies = {
  conversationId: string; userId: string; source: ServiceMode; manager: RealtimeManager;
  load: (query: MessagesQuery, signal: AbortSignal) => Promise<Page<MessageDto>>;
  send: (body: { clientMessageId: string; body: string }, signal: AbortSignal) => Promise<MessageDto>;
  createId: () => string; now?: () => number;
};
export function createConversationController(d: Dependencies) {
  const now = d.now ?? Date.now;
  const observers = new Set<() => void>(); const owners = new Set<symbol>();
  let canonical = new Map<number, MessageDto>(); const outbox = new Map<string, Pending>();
  let disposed = false; let operation = 0; let read: AbortController | null = null;
  const writes = new Set<AbortController>(); let offEvents: (() => void) | null = null;
  let offTransport: (() => void) | null = null; let lastJoin = -1; let target = 0; let suspended = false;
  let state = { messages: [] as MessageDto[], rows: [] as MessageRow[], draft: '', fieldError: '', loading: false, initialized: false,
    synchronized: false, contiguousSeq: 0, error: null as ApiError | null, sending: false,
    retryAt: 0, accessDenied: false };
  const normalized = (error: unknown) => error instanceof ApiError ? error : new ApiError('network', { source: d.source });
  const invalid = () => new ApiError('invalid_response', { source: d.source });
  function publish(patch: Partial<typeof state> = {}) {
    if (disposed) return;
    let contiguousSeq = 0; while (canonical.has(contiguousSeq + 1)) contiguousSeq++;
    const rows: MessageRow[] = [...canonical.values()].sort((a, b) => a.seq - b.seq).map((m) => ({
      key: m.senderId + ':' + m.clientMessageId, body: m.body, status: 'confirmed', seq: m.seq, createdAt: m.createdAt,
      senderId: m.senderId, clientMessageId: m.clientMessageId }));
    outbox.forEach((m) => rows.push({ ...m, key: d.userId + ':' + m.clientMessageId, senderId: d.userId, seq: null }));
    state = { ...state, ...patch, messages: [...canonical.values()].sort((a, b) => a.seq - b.seq), rows, contiguousSeq, sending: [...outbox.values()].some((m) => m.status === 'pending') };
    if (contiguousSeq < target || contiguousSeq < Math.max(...canonical.keys(), 0)) state.synchronized = false;
    observers.forEach((fn) => fn());
  }
  function merge(raw: unknown[]) {
    const next = new Map(canonical);
    for (const value of raw) {
      const parsed = messageSchema.safeParse(value); if (!parsed.success) throw invalid();
      const m = parsed.data; if (m.conversationId !== d.conversationId) throw invalid();
      const sameSeq = next.get(m.seq);
      const sameIdentity = [...next.values()].find((other) => other.id === m.id
        || (other.senderId === m.senderId && other.clientMessageId === m.clientMessageId));
      const equal = (a: MessageDto) => (Object.keys(m) as (keyof MessageDto)[]).every((key) => a[key] === m[key]);
      if ((sameSeq && !equal(sameSeq)) || (sameIdentity && !equal(sameIdentity))) throw invalid();
      const pending = m.senderId === d.userId ? outbox.get(m.clientMessageId) : undefined;
      if (pending && pending.body !== m.body) throw invalid();
      next.set(m.seq, m);
    }
    canonical = next;
    for (const m of next.values()) if (m.senderId === d.userId) outbox.delete(m.clientMessageId);
    publish();
  }
  function fail(error: unknown) {
    const value = normalized(error);
    if (['unauthorized', 'forbidden', 'not_found'].includes(value.kind)) {
      read?.abort(); writes.forEach((w) => w.abort()); canonical.clear(); outbox.clear(); operation++;
      publish({ draft: '', fieldError: '', loading: false, synchronized: false, accessDenied: true, error: value });
    } else publish({ loading: false, synchronized: false, error: value, retryAt: Math.max(state.retryAt, value.retryAt ?? 0) });
  }
  function receive(message: MessageDto) {
    if (disposed || !owners.size || state.accessDenied) return;
    try { merge([message]);
      if (state.contiguousSeq < Math.max(...canonical.keys(), 0)) {
        publish({ synchronized: false });
        if (!state.loading && joined()) void recover();
      }
    } catch (error) { fail(error); }
  }
  const joined = () => d.manager.getSnapshot().joinedConversationId === d.conversationId;
  async function recover() {
    if (disposed || !owners.size || state.accessDenied || d.manager.getSnapshot().reason === 'inactive' || state.retryAt > now()) return;
    const version = ++operation; read?.abort(); const controller = new AbortController(); read = controller;
    const start = state.contiguousSeq; let previous = start; let cursor: string | undefined;
    const seen = new Set<string>(); publish({ loading: true, synchronized: false, error: null });
    try {
      // A new run starts at the contiguous prefix, never at the greatest observed seq.
      // Cursor pages continue that run and never combine cursor with afterSeq.
      for (let count = 0; count < 100; count++) {
        const query: MessagesQuery = cursor === undefined ? { afterSeq: start, limit: 20 } : { cursor, limit: 20 };
        const raw = await d.load(query, controller.signal);
        if (disposed || controller.signal.aborted || version !== operation || !owners.size) return;
        const parsed = pageSchema(messageSchema).safeParse(raw);
        if (!parsed.success || parsed.data.items.length > 20) throw invalid();
        const page = parsed.data;
        for (const m of page.items) { if (m.seq !== previous + 1) throw invalid(); previous = m.seq; }
        merge(page.items);
        if (page.nextCursor === null) {
          if (state.contiguousSeq < target || state.contiguousSeq < Math.max(...canonical.keys(), 0)) throw invalid();
          publish({ initialized: true, loading: false, synchronized: joined(), error: null }); return;
        }
        if (seen.has(page.nextCursor)) throw invalid();
        seen.add(page.nextCursor); cursor = page.nextCursor;
      }
      // Bound a single catch-up pass; an explicit retry continues from the committed prefix.
      throw new ApiError('server', { source: d.source });
    } catch (error) {
      if (!disposed && !controller.signal.aborted && version === operation) fail(error);
    } finally { if (read === controller) read = null; }
  }
  function transportChanged() {
    if (disposed || !owners.size || state.accessDenied) return;
    const transport = d.manager.getSnapshot();
    if (transport.reason === 'inactive') {
      suspended = true; operation++; read?.abort(); read = null;
      publish({ loading: false, synchronized: false }); return;
    }
    if (suspended && transport.reason === 'mock') { suspended = false; void recover(); }
    if (transport.joinedConversationId === d.conversationId) {
      if (transport.joinVersion !== lastJoin) {
        suspended = false; lastJoin = transport.joinVersion ?? 0; target = transport.joinLastSeq ?? 0; void recover();
      }
    } else {
      publish({ synchronized: false });
      if (transport.error && ['unauthorized', 'forbidden', 'not_found'].includes(transport.error.kind)) fail(transport.error);
    }
  }
  async function transmit(record: Pending) {
    if (disposed || state.accessDenied || state.sending || d.manager.getSnapshot().reason === 'inactive' || state.retryAt > now()) return;
    record.status = 'pending'; record.error = undefined; outbox.set(record.clientMessageId, record); publish();
    const controller = new AbortController(); writes.add(controller);
    try {
      const result = await d.send({ clientMessageId: record.clientMessageId, body: record.body }, controller.signal);
      if (disposed || controller.signal.aborted || state.accessDenied) return;
      if (result.senderId !== d.userId || result.clientMessageId !== record.clientMessageId || result.body !== record.body) throw invalid();
      merge([result]);
      if (!state.loading && owners.size && joined() && state.contiguousSeq < Math.max(...canonical.keys(), 0)) void recover();
    } catch (error) {
      if (disposed || controller.signal.aborted || state.accessDenied) return;
      const value = normalized(error);
      // A concurrent event or history page may already have confirmed the operation.
      if (outbox.has(record.clientMessageId)) {
        record.status = 'failed'; record.error = value;
        publish({ retryAt: Math.max(state.retryAt, value.retryAt ?? 0) });
        if (['unauthorized', 'forbidden', 'not_found'].includes(value.kind)) fail(value);
      }
    } finally { writes.delete(controller); }
  }
  return {
    getSnapshot: () => state,
    subscribe(fn: () => void) { observers.add(fn); return () => { observers.delete(fn); }; },
    acquireFocus() {
      if (disposed) return () => undefined;
      const owner = Symbol(); owners.add(owner);
      if (owners.size === 1) {
        offEvents = d.manager.subscribeMessages(d.conversationId, receive, fail);
        offTransport = d.manager.subscribe(transportChanged); lastJoin = -1;
        if (joined()) transportChanged(); else void recover();
      }
      return () => { if (!owners.delete(owner) || owners.size) return;
        offEvents?.(); offTransport?.(); offEvents = null; offTransport = null;
        operation++; read?.abort(); read = null; publish({ loading: false, synchronized: false }); };
    },
    setDraft(draft: string) { if (!disposed && !state.accessDenied) publish({ draft, fieldError: '' }); },
    async submit() {
      if (disposed || state.sending || state.accessDenied || d.manager.getSnapshot().reason === 'inactive' || state.retryAt > now()) return;
      try {
        const payload = input(sendMessageInput, { clientMessageId: d.createId(), body: state.draft }, d.source);
        if (utf8Size(JSON.stringify({ conversationId: d.conversationId, ...payload })) > 8192) throw new ApiError('validation', { source: d.source });
        publish({ draft: '', fieldError: '' });
        await transmit({ ...payload, status: 'pending' });
      } catch { publish({ fieldError: 'Saisissez un texte valide de 1 à 2 000 caractères (maximum 8 Kio).' }); }
    },
    retrySend(id: string) {
      const record = outbox.get(id);
      if (record?.status === 'failed' && record.error && canRetryMessage(record.error)) return transmit(record);
      return Promise.resolve();
    },
    recover,
    dispose() {
      if (disposed) return;
      operation++; read?.abort(); writes.forEach((w) => w.abort()); offEvents?.(); offTransport?.();
      owners.clear(); canonical.clear(); outbox.clear(); publish({ draft: '', fieldError: '', error: null, loading: false, initialized: false, synchronized: false, accessDenied: true });
      disposed = true; observers.clear();
    },
  };
}
export type ConversationController = ReturnType<typeof createConversationController>;

export function canRetryMessage(error?: ApiError) {
  return error !== undefined && ['network', 'timeout', 'cancelled', 'server', 'rate_limited', 'invalid_response'].includes(error.kind);
}
