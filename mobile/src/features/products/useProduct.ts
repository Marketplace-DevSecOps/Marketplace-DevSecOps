import { useCallback, useRef, useState } from 'react';
import { productSchema, uuid, type ProductDto } from '../../schemas/api';
import { getApiServices } from '../../services';
import type { createProductsService } from '../../services/products';
import { useForegroundEffect } from '../../hooks/useForegroundEffect';
import { ApiError, type ServiceMode } from '../../services/errors';

export type LoadProduct = ReturnType<typeof createProductsService>['get'];
export const loadConfiguredProduct: LoadProduct = async (id, options) => getApiServices().products.get(id, options);
type State = { id: string; load: LoadProduct; product: ProductDto | null; error: ApiError | null; loading: boolean };
export function useProduct(id: string, load: LoadProduct, source: ServiceMode) {
  const [state, setState] = useState<State>({ id, load, product: null, error: null, loading: true });
  const [attempt, setAttempt] = useState(0);
  const pending = useRef(false);
  const cooldown = useRef<{ load: typeof load; source: ServiceMode; id: string; until: number } | null>(null);
  useForegroundEffect(useCallback(() => {
    if (cooldown.current?.load === load && cooldown.current.source === source && cooldown.current.id === id && cooldown.current.until > Date.now()) return;
    let active = true;
    const abort = new AbortController();
    pending.current = true;
    setState({ id, load, product: null, error: null, loading: true });
    void Promise.resolve().then(async () => {
      try {
        if (abort.signal.aborted) return;
        if (!uuid.safeParse(id).success) throw new ApiError('validation', { source });
        const result = await load(id.toLowerCase(), { signal: abort.signal });
        if (!active) return;
        const checked = productSchema.safeParse(result);
        if (!checked.success || checked.data.id.toLowerCase() !== id.toLowerCase()) {
          throw new ApiError('invalid_response', { source });
        }
        setState({ id, load, loading: false, product: checked.data, error: null });
      } catch (error: unknown) {
        if (active && error instanceof ApiError) cooldown.current = { load, source, id, until: error.retryAt ?? 0 };
        if (active) setState({ id, load, loading: false, product: null,
          error: error instanceof ApiError ? error : new ApiError('network', { source }) });
      } finally { if (active) pending.current = false; }
    });
    return () => { active = false; abort.abort(); pending.current = false; };
  }, [id, load, source, attempt]));
  function retry() {
    if (pending.current || (state.error?.retryAt ?? 0) > Date.now()) return;
    pending.current = true;
    setAttempt((old) => old + 1);
  }
  // Never expose a previous resource while React is preparing the new effect.
  const current = state.id === id && state.load === load ? state
    : { product: null, error: null, loading: true };
  return { ...current, retry };
}
