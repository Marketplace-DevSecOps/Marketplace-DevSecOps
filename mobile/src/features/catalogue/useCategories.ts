import { useCallback, useRef, useState } from 'react';
import type { CategoryDto } from '../../schemas/api';
import type { createCategoriesService } from '../../services/categories';
import { useForegroundEffect } from '../../hooks/useForegroundEffect';
import { ApiError, type ServiceMode } from '../../services/errors';
import { getApiServices } from '../../services';

export type LoadCategories = ReturnType<typeof createCategoriesService>['list'];
export const loadConfiguredCategories: LoadCategories = async (options) => getApiServices().categories.list(options);
type CategoriesState = { items: readonly CategoryDto[]; loading: boolean; error: ApiError | null };
export function useCategories(load: LoadCategories, source: ServiceMode) {
  const [state, setState] = useState<CategoriesState>({ items: [], loading: true, error: null });
  const [attempt, setAttempt] = useState(0);
  const pending = useRef(false);
  const cooldown = useRef<{ load: typeof load; source: ServiceMode; until: number } | null>(null);
  useForegroundEffect(useCallback(() => {
    if (cooldown.current?.load === load && cooldown.current.source === source && cooldown.current.until > Date.now()) return;
    let active = true;
    const abort = new AbortController();
    pending.current = true;
    setState({ items: [], loading: true, error: null });
    void Promise.resolve().then(async () => {
      try {
        if (abort.signal.aborted) return;
        const result = await load({ signal: abort.signal });
        if (active) setState({ items: result.items, loading: false, error: null });
      } catch (error: unknown) {
        if (active && error instanceof ApiError) cooldown.current = { load, source, until: error.retryAt ?? 0 };
        if (active) setState({ items: [], loading: false,
          error: error instanceof ApiError ? error : new ApiError('network', { source }) });
      } finally { if (active) pending.current = false; }
    });
    return () => { active = false; abort.abort(); pending.current = false; };
  }, [load, source, attempt]));
  function retry() {
    if (pending.current || (state.error?.retryAt ?? 0) > Date.now()) return;
    pending.current = true;
    setAttempt((old) => old + 1);
  }
  return { ...state, retry };
}
