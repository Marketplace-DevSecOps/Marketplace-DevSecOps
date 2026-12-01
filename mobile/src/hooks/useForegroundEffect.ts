import { useEffect } from 'react';
import { AppState } from 'react-native';

// Read effects pause in background; only a return to active starts another read.
// Mutations must never use this hook to replay their work.
export function useForegroundEffect(setup: () => void | (() => void)) {
  useEffect(() => {
    let running = false; let cleanup: void | (() => void);
    const update = (state: string | null | undefined) => {
      const active = state !== 'background' && state !== 'inactive';
      if (active && !running) { running = true; cleanup = setup(); }
      else if (!active && running) { running = false; cleanup?.(); cleanup = undefined; }
    };
    const subscription = AppState.addEventListener('change', update); update(AppState.currentState);
    return () => { subscription.remove(); if (running) cleanup?.(); };
  }, [setup]);
}
