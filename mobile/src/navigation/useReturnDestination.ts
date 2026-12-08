import { useEffect } from 'react';
import { router, useGlobalSearchParams, usePathname } from 'expo-router';
import { useSession } from '../features/auth/SessionProvider';
import { safeReturnPath } from './destinations';

export function useReturnDestination(authPath: '/login' | '/register') {
  const { returnTo } = useGlobalSearchParams<{ returnTo?: string | string[] }>();
  const pathname = usePathname();
  const { navigation } = useSession();
  const target = safeReturnPath(returnTo);
  useEffect(() => {
    if (returnTo === undefined || pathname !== authPath) return;
    if (target) navigation.remember(target);
    else navigation.reject();
    // Keep the intent in memory; remove it from the auth route's URL and history entry.
    router.replace(authPath);
  }, [returnTo, target, navigation, pathname, authPath]);
  return navigation.wasRejected() || (returnTo !== undefined && target === null);
}
