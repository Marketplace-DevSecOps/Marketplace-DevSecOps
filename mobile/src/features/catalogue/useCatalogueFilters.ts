import { useEffect, useMemo, useRef, useState } from 'react';
import type { createCatalogueController } from './catalogueController';
import { defaultDraft, SEARCH_DELAY_MS, validateFilters, type FilterDraft } from './filters';

export function useCatalogueFilters(controller: ReturnType<typeof createCatalogueController>) {
  const [draft, setDraft] = useState(defaultDraft);
  const edited = useRef(false);
  const revision = useRef(0);
  const scheduled = useRef<ReturnType<typeof setTimeout> | null>(null);
  const validation = useMemo(() => validateFilters(draft), [draft]);
  useEffect(() => {
    if (!edited.current) return;
    controller.prepareSearch();
    if (!validation.value) return;
    const current = revision.current;
    const timer = setTimeout(() => {
      if (revision.current === current) void controller.search(validation.value!);
    }, SEARCH_DELAY_MS);
    scheduled.current = timer;
    return () => clearTimeout(timer);
  }, [controller, validation]);
  function edit(patch: Partial<FilterDraft>) {
    edited.current = true;
    revision.current++;
    if (scheduled.current !== null) clearTimeout(scheduled.current);
    // Invalidate synchronously: no old result may commit during the debounce window.
    controller.prepareSearch();
    setDraft((old) => ({ ...old, ...patch }));
  }
  return { draft, errors: validation.errors, valid: validation.value !== null,
    edit, reset: () => edit(defaultDraft) };
}
