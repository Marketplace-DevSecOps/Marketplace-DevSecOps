import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { sessionService, type SessionService } from '../../services/session';
import { createNavigationIntents, type NavigationIntents } from '../../navigation/intents';
import { RealtimeProvider } from '../realtime/RealtimeProvider';
import type { RealtimeManager } from '../../services/realtime/realtimeManager';

function sessionValue(service: SessionService, state: ReturnType<SessionService['getSnapshot']>, navigation: NavigationIntents) {
  return {
    state,
    service,
    navigation,
    retry: () => { void service.restore().catch(() => undefined); },
    login: (credentials: Parameters<SessionService['login']>[0]) => service.login(credentials),
    logout: () => { navigation.endSession(); return service.logout(); },
    registerPrivateCleanup: (cleanup: () => void) => service.registerPrivateCleanup(cleanup),
  };
}
const SessionContext = createContext<ReturnType<typeof sessionValue> | null>(null);

export function SessionProvider({ children, service = sessionService, realtimeManager }: PropsWithChildren<{
  service?: SessionService; realtimeManager?: RealtimeManager;
}>) {
  const state = useSyncExternalStore(service.subscribe, service.getSnapshot, service.getSnapshot);
  const navigation = useMemo(() => createNavigationIntents(service.getSnapshot().notice?.reason === 'logout'), [service]);
  useEffect(() => {
    let previous = service.getSnapshot();
    const unsubscribe = service.subscribe(() => {
      const next = service.getSnapshot();
      if (next.generation !== previous.generation) {
        if (next.notice?.reason === 'logout' || (previous.user !== null && next.status === 'signingIn')) navigation.endSession();
        else if (previous.user !== null) navigation.clear();
      }
      if (previous.user === null && next.user !== null) navigation.validatedSession();
      previous = next;
    });
    void service.restore().catch(() => undefined);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void service.ensureFresh().catch(() => undefined);
    });
    return () => { subscription.remove(); unsubscribe(); };
  }, [service, navigation]);
  const value = useMemo(() => sessionValue(service, state, navigation), [service, state, navigation]);
  return <SessionContext.Provider value={value}><RealtimeProvider service={service} manager={realtimeManager}>{children}</RealtimeProvider></SessionContext.Provider>;
}
export function useOptionalSession() { return useContext(SessionContext); }
export function useSession() {
  const context = useOptionalSession();
  if (!context) throw new Error('SessionProvider is required');
  return context;
}
