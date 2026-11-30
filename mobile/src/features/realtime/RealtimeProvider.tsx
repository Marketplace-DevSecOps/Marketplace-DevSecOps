import { createContext, useContext, useEffect, useMemo, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import type { SessionService } from '../../services/session';
import type { RealtimeManager } from '../../services/realtime/realtimeManager';
import { getRealtimeManager } from '../../services/realtime/runtime';

const RealtimeContext = createContext<RealtimeManager | null>(null);
export function RealtimeProvider({ children, service, manager: supplied }: PropsWithChildren<{
  service: SessionService; manager?: RealtimeManager;
}>) {
  const manager = useMemo(() => supplied ?? getRealtimeManager(service), [service, supplied]);
  useEffect(() => {
    const active = (state: string | null | undefined) => state !== 'background' && state !== 'inactive';
    manager.setForeground(active(AppState.currentState));
    const release = manager.acquire();
    const subscription = AppState.addEventListener('change', (state) => manager.setForeground(active(state)));
    return () => { subscription.remove(); release(); };
  }, [manager]);
  return <RealtimeContext.Provider value={manager}>{children}</RealtimeContext.Provider>;
}
export function useOptionalRealtime() { return useContext(RealtimeContext); }
