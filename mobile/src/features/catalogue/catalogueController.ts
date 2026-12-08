import type { Page, ProductDto } from '../../schemas/api';
import { ApiError, type ServiceMode } from '../../services/errors';
import type { createProductsService } from '../../services/products';
import { productsQuery } from '../../schemas/api';
import type { CatalogueFilters } from './filters';

export type LoadProducts = ReturnType<typeof createProductsService>['list'];
type Scope = 'initial' | 'more' | 'refresh';
export type CatalogueSnapshot = Readonly<{
  items: readonly ProductDto[]; initialized: boolean;
  phase: 'initial' | 'idle' | 'more' | 'refresh';
  nextCursor: string | null; autoPaused: boolean;
  searchPending: boolean;
  error: { scope: Scope; value: ApiError } | null;
}>;
function mergeUnique(old: readonly ProductDto[], page: readonly ProductDto[]): ProductDto[] {
  const ids = new Set(old.map((item) => item.id.toLowerCase()));
  const merged = [...old];
  for (const item of page) {
    const id = item.id.toLowerCase();
    if (!ids.has(id)) { ids.add(id); merged.push(item); }
  }
  return merged;
}

export function createCatalogueController(load: LoadProducts, source: ServiceMode, now = Date.now) {
  let snapshot: CatalogueSnapshot = {
    items: [], initialized: false, phase: 'initial', nextCursor: null, autoPaused: false, searchPending: false, error: null,
  };
  let epoch = 0;
  let active = true;
  let started = false;
  let usedCursors = new Set<string>();
  let filters: CatalogueFilters = { sort: 'newest' };
  let cooldown: ApiError | null = null;
  let flight: { scope: Scope; abort: AbortController; promise: Promise<void> } | null = null;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<CatalogueSnapshot>) => {
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((listener) => listener());
  };
  function request(scope: Scope): Promise<void> {
    if (!active || snapshot.searchPending) return Promise.resolve();
    if (cooldown && (cooldown.retryAt ?? 0) > now()) {
      publish({ phase: 'idle', error: { scope, value: cooldown } });
      return Promise.resolve();
    }
    cooldown = null;
    if (flight) {
      if (scope !== 'refresh' || flight.scope !== 'more') return flight.promise;
      // Refresh supersedes pagination. The old response cannot commit, even if it ignores abort.
      epoch++;
      flight.abort.abort();
      flight = null;
    }
    const cursor = scope === 'more' ? snapshot.nextCursor : null;
    if (scope === 'more' && (!snapshot.initialized || !cursor)) return Promise.resolve();
    const generation = ++epoch;
    const abort = new AbortController();
    const promise = Promise.resolve().then(async () => {
      try {
        if (abort.signal.aborted) return;
        const page: Page<ProductDto> = await load(
          { ...filters, limit: 20, ...(cursor ? { cursor } : {}) }, { signal: abort.signal },
        );
        if (!active || epoch !== generation) return;
        if (page.nextCursor && (page.nextCursor === cursor || (scope === 'more' && usedCursors.has(page.nextCursor)))) {
          throw new ApiError('invalid_response', { source });
        }
        const items = mergeUnique(scope === 'more' ? snapshot.items : [], page.items);
        const noProgress = scope === 'more' && items.length === snapshot.items.length;
        if (scope !== 'more') usedCursors = new Set();
        else if (cursor) usedCursors.add(cursor);
        publish({ items, initialized: true, phase: 'idle', nextCursor: page.nextCursor,
          autoPaused: noProgress && page.nextCursor !== null, error: null });
      } catch (error: unknown) {
        if (!active || epoch !== generation) return;
        const value = error instanceof ApiError ? error : new ApiError('network', { source });
        if ((value.retryAt ?? 0) > now()) cooldown = value;
        publish({ phase: 'idle', error: {
          scope, value,
        } });
      } finally {
        if (epoch === generation) flight = null;
      }
    });
    // Set the guard before publishing: an onEndReached callback cannot start a duplicate.
    flight = { scope, abort, promise };
    publish({ phase: scope, error: null });
    return promise;
  }
  function prepareSearch() {
    epoch++;
    flight?.abort.abort();
    flight = null;
    usedCursors = new Set();
    publish({ items: [], initialized: false, phase: 'idle', nextCursor: null,
      autoPaused: false, searchPending: true, error: null });
  }
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    start() {
      active = true;
      if (started) return flight?.promise ?? Promise.resolve();
      started = true;
      return request(snapshot.initialized ? 'refresh' : 'initial');
    },
    loadMore(automatic = false) {
      if (snapshot.error || (automatic && snapshot.autoPaused)) return Promise.resolve();
      return request('more');
    },
    refresh() { return request(snapshot.initialized ? 'refresh' : 'initial'); },
    retry() { return snapshot.error ? request(snapshot.error.scope) : Promise.resolve(); },
    prepareSearch,
    search(next: CatalogueFilters) {
      // Recheck the public query boundary even when called outside the filter form.
      const parsed = productsQuery.safeParse(next);
      prepareSearch();
      if (!parsed.success || Object.hasOwn(next, 'cursor') || Object.hasOwn(next, 'limit')) {
        publish({ searchPending: false, error: { scope: 'initial', value: new ApiError('validation', { source }) } });
        return Promise.resolve();
      }
      filters = { ...parsed.data, sort: parsed.data.sort ?? 'newest' };
      publish({ searchPending: false });
      return request('initial');
    },
    pause() {
      active = false; started = false; epoch++;
      flight?.abort.abort(); flight = null;
      publish({ phase: 'idle' });
    },
    stop() {
      active = false; started = false; epoch++;
      flight?.abort.abort();
      flight = null;
    },
  };
}
