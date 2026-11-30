import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

export function useRetryRemaining(deadline?: number) {
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    setClock(Date.now());
    if (deadline === undefined || deadline <= Date.now()) return;
    const foreground = AppState.addEventListener('change', state => { if (state === 'active') setClock(Date.now()); });
    const timer = setInterval(() => {
      const at = Date.now();
      setClock(at);
      if (at >= deadline) clearInterval(timer);
    }, 1000);
    return () => { clearInterval(timer); foreground.remove(); };
  }, [deadline]);
  return deadline === undefined ? 0 : Math.max(0, Math.ceil((deadline - clock) / 1000));
}
