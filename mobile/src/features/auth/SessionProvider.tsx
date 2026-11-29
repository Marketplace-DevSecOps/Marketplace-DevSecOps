import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { sessionService, type SessionService } from '../../services/session';

function sessionValue(service: SessionService, state: ReturnType<SessionService['getSnapshot']>) {
  return {
    state,
    retry: () => { void service.restore().catch(() => undefined); },
    login: (credentials: Parameters<SessionService['login']>[0]) => service.login(credentials),
    logout: () => service.logout(),
    registerPrivateCleanup: (cleanup: () => void) => service.registerPrivateCleanup(cleanup),
  };
}
const SessionContext = createContext<ReturnType<typeof sessionValue> | null>(null);

export function SessionProvider({ children, service = sessionService }: PropsWithChildren<{ service?: SessionService }>) {
  const state = useSyncExternalStore(service.subscribe, service.getSnapshot, service.getSnapshot);
  useEffect(() => {
    void service.restore().catch(() => undefined);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void service.ensureFresh().catch(() => undefined);
    });
    return () => { subscription.remove(); };
  }, [service]);
  const value = useMemo(() => sessionValue(service, state), [service, state]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
export function useOptionalSession() { return useContext(SessionContext); }
export function useSession() {
  const context = useOptionalSession();
  if (!context) throw new Error('SessionProvider is required');
  return context;
}
