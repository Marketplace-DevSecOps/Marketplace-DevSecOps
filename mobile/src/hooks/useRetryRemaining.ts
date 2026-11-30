import { useEffect, useState } from 'react';

export function useRetryRemaining(deadline?: number) {
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    setClock(Date.now());
    if (deadline === undefined || deadline <= Date.now()) return;
    const timer = setInterval(() => {
      const at = Date.now();
      setClock(at);
      if (at >= deadline) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  return deadline === undefined ? 0 : Math.max(0, Math.ceil((deadline - clock) / 1000));
}
