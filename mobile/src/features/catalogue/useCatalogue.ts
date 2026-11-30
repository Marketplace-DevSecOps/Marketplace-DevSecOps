import { useForegroundEffect } from '../../hooks/useForegroundEffect';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { createCatalogueController, type LoadProducts } from './catalogueController';
import type { ServiceMode } from '../../services/errors';

export function useCatalogue(load: LoadProducts, source: ServiceMode) {
  const controller = useMemo(() => createCatalogueController(load, source), [load, source]);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => () => controller.stop(), [controller]);
  useForegroundEffect(useCallback(() => { void controller.start(); return controller.pause; }, [controller]));
  return { state, controller };
}
