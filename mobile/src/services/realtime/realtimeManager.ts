import { input, messageSchema, sendMessageInput, uuid, type MessageDto } from '../../schemas/api';
import { utf8Size } from '../encoding';
import type { ApiConfig } from '../config';
import { ApiError } from '../errors';
import type { SessionService } from '../session';
import type { RequestCredential } from '../sessionTypes';
import { messageAck, roomAck, socketFailure } from './protocol';
import type { SocketFactory, SocketTransport, TransportEvent, TransportListener } from './socketTransport';

export type RealtimeSnapshot = Readonly<{
  active: boolean;
  status: 'offline' | 'connecting' | 'connected' | 'error';
  reason: 'inactive' | 'anonymous' | 'mock' | 'transport' | 'session' | null;
  desiredConversationId: string | null; joinedConversationId: string | null;
  error: ApiError | null; historySynchronized: false;
  joinVersion?: number; joinLastSeq?: number;
}>;
const empty = (): RealtimeSnapshot => ({ active: false, status: 'offline', reason: 'inactive', desiredConversationId: null,
  joinedConversationId: null, error: null, historySynchronized: false });
type Wire = { socket: SocketTransport; credential: RequestCredential; online: boolean;
  room: string | null; joining: string | null; sends: Set<() => void>; handlers: [TransportEvent, TransportListener][]; cancelAck: (() => void) | null };
export function asError(reason: unknown): Error {
  return reason instanceof Error ? reason : new Error(typeof reason === 'string' ? reason : 'Realtime operation failed');
}

export function createRealtimeManager({ session, configuration, createSocket, now = Date.now, random = Math.random }: {
  session: SessionService; configuration: () => ApiConfig; createSocket: SocketFactory; now?: () => number; random?: () => number;
}) {
  let state = empty();
  const observers = new Set<() => void>(); const owners = new Set<symbol>();
  const conversations = new Map<symbol, string>();
  const recipients = new Set<{ id: string; receive: (message: MessageDto) => void; invalid: (error: ApiError) => void }>();
  let joinVersion = 0;
  let foreground = true; let identity: string | null = null; let generation = -1;
  let config: ApiConfig | null = null; let wire: Wire | null = null;
  let attempts = 0; let revision = -1; let blocked = false; let epoch = 0;
  let authorizing = false; let draining: Wire | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let expiryTimer: ReturnType<typeof setTimeout> | null = null;
  let connectionTimer: ReturnType<typeof setTimeout> | null = null;
  let unsubscribe: (() => void) | null = null; let unregister: (() => void) | null = null;
  const publish = (patch: Partial<RealtimeSnapshot>) => {
    state = { ...state, ...patch, active: owners.size > 0 };
    observers.forEach((fn) => { try { fn(); } catch { /* Observers must not interrupt private cleanup. */ } });
  };
  const source = () => config?.mode ?? 'real';
  const activeSession = () => { const s = session.getSnapshot(); return s.user !== null && ['authenticated', 'refreshing'].includes(s.status); };
  const current = (value: Wire) => owners.size > 0 && foreground && wire === value && !value.credential.signal.aborted
    && generation === session.getSnapshot().generation && identity === session.getSnapshot().user?.id;
  function cancelTimers() {
    if (retryTimer) clearTimeout(retryTimer); retryTimer = null;
    if (expiryTimer) clearTimeout(expiryTimer); expiryTimer = null;
  }
  function retire() {
    const old = wire; wire = null;
    if (connectionTimer) clearTimeout(connectionTimer); connectionTimer = null;
    if (expiryTimer) clearTimeout(expiryTimer); expiryTimer = null;
    if (old) { old.handlers.forEach(([name, listener]) => old.socket.off(name, listener));
      old.cancelAck?.(); old.sends.forEach((cancel) => cancel()); old.socket.close(); }
    publish({ status: 'offline', joinedConversationId: null });
  }
  function clearPrivate() {
    epoch++; authorizing = false; cancelTimers(); retire(); conversations.clear(); recipients.clear();
    attempts = 0; revision = -1; blocked = false;
    publish({ ...empty(), reason: 'anonymous' });
  }
  function deny(value: Wire) {
    if (!current(value)) return;
    blocked = true; retire(); cancelTimers();
    publish({ status: 'error', reason: 'session', error: new ApiError('unauthorized', { source: source() }) });
    // The server cannot distinguish expired/revoked here. Never loop on refresh after a refusal.
    void session.rejectUnauthorized(value.credential).catch(() => undefined);
  }
  function fail(value: Wire, error: ApiError, reconnect: boolean) {
    if (!current(value)) return;
    if (error.kind === 'unauthorized') { deny(value); return; }
    retire();
    publish({ status: reconnect ? 'offline' : 'error', reason: 'transport', error });
    blocked = !reconnect || attempts >= 3;
    if (!blocked) {
      const delay = Math.max(Math.min(30000, 1000 * 2 ** (attempts - 1)) * (0.5 + Math.max(0, Math.min(1, random())) * 0.5), (error.retryAt ?? 0) - now());
      retryTimer = setTimeout(() => { retryTimer = null; void authorizeAndConnect(); }, delay);
    }
  }
  function ack(value: Wire, event: 'conversation:join' | 'conversation:leave', id: string): Promise<number> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error?: unknown, lastSeq = 0) => { if (settled) return; settled = true; clearTimeout(timer);
        value.cancelAck = null; if (error) reject(asError(error)); else resolve(lastSeq); };
      const timer = setTimeout(() => finish(new ApiError('timeout', { source: source() })), 10000);
      value.cancelAck = () => finish(new ApiError('cancelled', { source: source() }));
      try {
        value.socket.emit(event, { conversationId: id }, (raw) => {
          if (!current(value)) { finish(new ApiError('cancelled', { source: source() })); return; }
          try { const result = roomAck(raw, event, id, source(), now()); finish(undefined, 'lastMessageSeq' in result && typeof result.lastMessageSeq === 'number' ? result.lastMessageSeq : 0); } catch (error) { finish(error); }
        });
      } catch { finish(new ApiError('network', { source: source() })); }
    });
  }
  async function drain(value: Wire) {
    if (!current(value) || !value.online || draining === value) return;
    draining = value;
    try {
      while (current(value) && value.online && value.room !== state.desiredConversationId) {
        if (value.room) { const previous = value.room; await ack(value, 'conversation:leave', previous);
          if (!current(value)) return; value.room = null; publish({ joinedConversationId: null }); }
        const wanted = state.desiredConversationId;
        if (wanted) { value.joining = wanted; const lastSeq = await ack(value, 'conversation:join', wanted);
          if (!current(value)) return; value.room = wanted; value.joining = null;
          if (wanted === state.desiredConversationId) publish({ joinedConversationId: wanted, joinVersion: ++joinVersion, joinLastSeq: lastSeq }); }
      }
    } catch (error) {
      // An uncertain join/leave can leave a stale room. Closing the transport drops every room.
      if (current(value)) fail(value, error instanceof ApiError ? error : new ApiError('network', { source: source() }), false);
    } finally { if (draining === value) draining = null; }
  }
  function start(credential: RequestCredential) {
    retire(); attempts++;
    const socket = createSocket(new URL(config!.baseURL).origin, credential.accessToken);
    const value: Wire = { socket, credential, online: false, room: null, joining: null, sends: new Set(), handlers: [], cancelAck: null };
    wire = value;
    const on = (event: TransportEvent, listener: TransportListener) => { value.handlers.push([event, listener]); socket.on(event, listener); };
    on('connect', () => { if (!current(value)) return; value.online = true;
      if (connectionTimer) clearTimeout(connectionTimer); connectionTimer = null;
      publish({ status: 'connected', reason: null, error: null }); void drain(value); });
    on('message:created', (raw) => {
      if (!current(value) || !value.online) return;
      const parsed = messageSchema.safeParse(raw);
      if (!parsed.success) { recipients.forEach((r) => r.invalid(new ApiError('invalid_response', { source: source() }))); return; }
      const id = parsed.data.conversationId;
      if (id !== state.desiredConversationId || (id !== value.room && id !== value.joining)) return;
      recipients.forEach((r) => { if (r.id === id) r.receive(parsed.data); });
    });
    on('connect_error', (raw) => {
      if (!current(value)) return;
      const data = raw && typeof raw === 'object' && 'data' in raw ? raw.data : undefined;
      fail(value, data === undefined ? new ApiError('network', { source: source() }) : socketFailure(data, source(), now()), data === undefined);
    });
    on('disconnect', (reason) => {
      if (!current(value)) return;
      if (reason === 'io server disconnect') deny(value);
      else fail(value, new ApiError('network', { source: source() }), true);
    });
    connectionTimer = setTimeout(() => { connectionTimer = null;
      fail(value, new ApiError('timeout', { source: source() }), true);
    }, 10000);
    expiryTimer = setTimeout(() => { expiryTimer = null; if (!current(value)) return;
      retire(); publish({ status: 'connecting', reason: null }); void authorizeAndConnect();
    }, Math.min(2147483647, Math.max(0, credential.expiresAt - now())));
    publish({ status: 'connecting', reason: null, error: null });
    try { socket.connect(); } catch { fail(value, new ApiError('network', { source: source() }), true); }
  }
  async function authorizeAndConnect() {
    if (!owners.size || !foreground || !unregister || !activeSession() || authorizing || retryTimer) return;
    const operation = epoch; authorizing = true;
    try {
      config = configuration();
      if (config.mode === 'mock') { publish({ status: 'offline', reason: 'mock', error: null }); return; }
      const credential = await session.authorize(session.scope());
      if (operation !== epoch || !owners.size || !foreground || credential.signal.aborted || !activeSession()) return;
      if (credential.revision !== revision) { revision = credential.revision; attempts = 0; blocked = false; }
      if (wire?.credential.revision === credential.revision || blocked) return;
      if (!Number.isFinite(credential.expiresAt) || credential.expiresAt <= now()) {
        blocked = true; void session.rejectUnauthorized(credential).catch(() => undefined); return;
      }
      start(credential);
    } catch (error) {
      if (operation === epoch && owners.size && foreground && activeSession()) {
        blocked = true; retire(); publish({ status: 'error', reason: 'session',
          error: error instanceof ApiError ? error : new ApiError('configuration', { source: source() }) });
      }
    } finally { if (operation === epoch) authorizing = false; }
  }
  function reconcile() {
    if (!owners.size) return;
    const next = session.getSnapshot();
    if (generation !== next.generation || identity !== next.user?.id) {
      clearPrivate(); generation = next.generation; identity = next.user?.id ?? null;
    }
    if (!activeSession()) { retire(); publish({ status: 'offline', reason: 'anonymous' }); return; }
    if (!unregister) {
      try { unregister = session.registerPrivateCleanup(clearPrivate); }
      catch { blocked = true; retire(); publish({ status: 'error', reason: 'session', error: new ApiError('configuration', { source: source() }) }); return; }
    }
    if (!foreground) return;
    if (next.status === 'refreshing') { cancelTimers(); retire(); publish({ status: 'connecting', reason: null }); return; }
    void authorizeAndConnect();
  }
  function selectConversation() {
    const wanted = [...conversations.values()].at(-1) ?? null;
    if (wanted === state.desiredConversationId) return;
    publish({ desiredConversationId: wanted, joinedConversationId: null });
    if (wire) void drain(wire);
  }
  return {
    getSnapshot: () => state,
    subscribe(fn: () => void) { observers.add(fn); return () => { observers.delete(fn); }; },
    acquire() {
      const owner = Symbol(); owners.add(owner);
      if (owners.size === 1) { unsubscribe = session.subscribe(reconcile); reconcile(); }
      return () => { if (!owners.delete(owner) || owners.size) return;
        unsubscribe?.(); unregister?.(); unsubscribe = null; unregister = null;
        clearPrivate(); identity = null; generation = -1; config = null; publish(empty()); };
    },
    setForeground(active: boolean) {
      if (foreground === active) return;
      foreground = active;
      if (!active) { epoch++; authorizing = false; cancelTimers(); retire(); publish({ status: 'offline', reason: 'inactive', error: null }); }
      else { attempts = 0; blocked = false; reconcile(); }
    },
    watchConversation(id: string) {
      const parsed = uuid.safeParse(id);
      if (!parsed.success || !owners.size || !activeSession()) return () => undefined;
      const lease = Symbol(); conversations.set(lease, parsed.data.toLowerCase()); selectConversation();
      return () => { if (conversations.delete(lease)) selectConversation(); };
    },
    subscribeMessages(id: string, receive: (message: MessageDto) => void, invalid: (error: ApiError) => void) {
      const record = { id: input(uuid, id, source()).toLowerCase(), receive, invalid };
      recipients.add(record); return () => { recipients.delete(record); };
    },
    sendMessage(id: string, body: { clientMessageId: string; body: string }, options: { signal?: AbortSignal } = {}): Promise<MessageDto> {
      const payload = { conversationId: input(uuid, id, source()).toLowerCase(), ...input(sendMessageInput, body, source()) };
      if (utf8Size(JSON.stringify(payload)) > 8192) return Promise.reject(new ApiError('validation', { source: source() }));
      const value = wire;
      if (!value || !current(value) || !value.online || value.room !== payload.conversationId) return Promise.reject(new ApiError('network', { source: source() }));
      if (options.signal?.aborted) return Promise.reject(new ApiError('cancelled', { source: source() }));
      const senderId = identity;
      return new Promise((resolve, reject) => {
        let settled = false;
        const finish = (error?: ApiError, message?: MessageDto) => {
          if (settled) return; settled = true; clearTimeout(timer); value.sends.delete(cancel);
          options.signal?.removeEventListener('abort', cancel);
          if (error) reject(asError(error)); else resolve(message!);
        };
        const cancel = () => finish(new ApiError('cancelled', { source: source() }));
        const timer = setTimeout(() => finish(new ApiError('timeout', { source: source() })), 10000);
        value.sends.add(cancel); options.signal?.addEventListener('abort', cancel, { once: true });
        try { value.socket.emit('message:send', payload, (raw) => {
          if (!current(value)) { cancel(); return; }
          try { const message = messageAck(raw, { ...payload, senderId: senderId! }, source(), now());
            if (settled) recipients.forEach((r) => { if (r.id === message.conversationId) r.receive(message); });
            else finish(undefined, message);
          } catch (error) { const normalized = error instanceof ApiError ? error : new ApiError('invalid_response', { source: source() });
            finish(normalized); if (normalized.kind === 'unauthorized') deny(value); }
        }); } catch { finish(new ApiError('network', { source: source() })); }
      });
    },
    retry() {
      if (state.status === 'connected' || state.status === 'connecting' || (state.error?.retryAt ?? 0) > now()) return;
      attempts = 0; blocked = false;
      if (!unregister) reconcile(); else void authorizeAndConnect();
    },
  };
}
export type RealtimeManager = ReturnType<typeof createRealtimeManager>;
