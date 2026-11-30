import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { createCatalogueController, type LoadProducts } from './catalogueController';
import type { ServiceMode } from '../../services/errors';

export function useCatalogue(load: LoadProducts, source: ServiceMode) {
  const controller = useMemo(() => createCatalogueController(load, source), [load, source]);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => {
    void controller.start();
    return () => controller.stop();
  }, [controller]);
  return { state, controller };
}
