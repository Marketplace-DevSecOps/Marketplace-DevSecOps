import { pageSchema, conversationSchema } from '../../schemas/api';
import { ApiError, type ServiceMode } from '../../services/errors';
import type { createConversationsService } from '../../services/conversations';
import { conversationView, type ConversationView } from './conversationView';

export type LoadConversations = ReturnType<typeof createConversationsService>['list'];
type Scope = 'initial' | 'more' | 'refresh';
type Snapshot = Readonly<{ items: readonly ConversationView[]; initialized: boolean;
  phase: 'initial' | 'idle' | 'more' | 'refresh'; nextCursor: string | null; autoPaused: boolean;
  error: { scope: Scope; value: ApiError } | null }>;
const initial = (): Snapshot => ({ items: [], initialized: false, phase: 'initial', nextCursor: null, autoPaused: false, error: null });
export function createConversationsController(load: LoadConversations, userId: string, source: ServiceMode, now = Date.now) {
  let snapshot = initial(); let active = true; let started = false; let epoch = 0;
  const cursors = new Set<string>(); const listeners = new Set<() => void>();
  let flight: { abort: AbortController; scope: Scope; promise: Promise<void> } | null = null;
  const publish = (patch: Partial<Snapshot>) => { snapshot = { ...snapshot, ...patch }; listeners.forEach((fn) => fn()); };
  function request(scope: Scope): Promise<void> {
    if (!active || (snapshot.error?.value.retryAt ?? 0) > now()) return Promise.resolve();
    if (flight) {
      if (scope !== 'refresh' || flight.scope !== 'more') return flight.promise;
      epoch++; flight.abort.abort(); flight = null;
    }
    const cursor = scope === 'more' ? snapshot.nextCursor : null;
    if (scope === 'more' && (!snapshot.initialized || !cursor)) return Promise.resolve();
    const current = ++epoch; const abort = new AbortController();
    const promise = Promise.resolve().then(async () => {
      try {
        if (abort.signal.aborted) return;
        const result = await load({ limit: 20, ...(cursor ? { cursor } : {}) }, { signal: abort.signal });
        if (!active || current !== epoch) return;
        const page = pageSchema(conversationSchema).safeParse(result);
        if (!page.success || page.data.items.length > 20 || (page.data.nextCursor
          && (page.data.nextCursor === cursor || (scope === 'more' && cursors.has(page.data.nextCursor))))) {
          throw new ApiError('invalid_response', { source });
        }
        const incoming = page.data.items.map((item) => conversationView(item, userId, source));
        const items = scope === 'more' ? [...snapshot.items] : [];
        const ids = new Set(items.map((item) => item.id.toLowerCase()));
        for (const item of incoming) if (!ids.has(item.id.toLowerCase())) { ids.add(item.id.toLowerCase()); items.push(item); }
        const noProgress = scope === 'more' && items.length === snapshot.items.length;
        if (scope !== 'more') cursors.clear(); else if (cursor) cursors.add(cursor);
        publish({ items, initialized: true, phase: 'idle', nextCursor: page.data.nextCursor,
          autoPaused: noProgress && page.data.nextCursor !== null, error: null });
      } catch (error: unknown) {
        if (!active || current !== epoch) return;
        const value = error instanceof ApiError ? error : new ApiError('network', { source });
        publish({ phase: 'idle', error: { scope: ['unauthorized', 'forbidden'].includes(value.kind) ? 'initial' : scope, value },
          ...(['unauthorized', 'forbidden'].includes(value.kind) ? { items: [], initialized: false, nextCursor: null } : {}) });
      } finally { if (epoch === current) flight = null; }
    });
    flight = { abort, scope, promise }; publish({ phase: scope, error: null }); return promise;
  }
  return {
    getSnapshot: () => snapshot,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    start() { active = true; if (started) return flight?.promise ?? Promise.resolve(); started = true; return request(snapshot.initialized ? 'refresh' : 'initial'); },
    refresh: () => request(snapshot.initialized ? 'refresh' : 'initial'),
    more(automatic = false) { return snapshot.error || (automatic && snapshot.autoPaused) ? Promise.resolve() : request('more'); },
    retry: () => snapshot.error ? request(snapshot.error.scope) : Promise.resolve(),
    pause() {
      active = false; started = false; epoch++;
      flight?.abort.abort(); flight = null;
      publish({ phase: 'idle' });
    },
    stop() { active = false; started = false; epoch++; flight?.abort.abort(); flight = null; cursors.clear();
      snapshot = { ...initial(), phase: 'idle' }; listeners.forEach((fn) => fn()); },
  };
}
