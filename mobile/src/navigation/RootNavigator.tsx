import { useEffect } from 'react';
import { Stack, usePathname } from 'expo-router';
import { useSession } from '../features/auth/SessionProvider';
import { stackOptions } from '../theme/theme';
import { isAuthPath, isPrivatePath, loginHref, safeReturnPath } from './destinations';
import { SessionRecovery } from './SessionRecovery';

export function RootNavigator() {
  const { state } = useSession();
  if (state.status === 'restoring') return <SessionRecovery />;
  return <ReadyNavigator />;
}
function ReadyNavigator() {
  const { state, navigation } = useSession();
  const pathname = usePathname();
  const authenticated = state.user !== null && (state.status === 'authenticated' || state.status === 'refreshing');
  const target = safeReturnPath(pathname);
  const malformedPrivate = isPrivatePath(pathname) && target === null;
  const canCapture = navigation.automaticCaptureAllowed() && state.status !== 'signingIn' && state.notice?.reason !== 'logout';
  const redirect = malformedPrivate ? '/invalid-link'
    : target && isPrivatePath(target) && canCapture ? loginHref(target) : '/login';
  useEffect(() => {
    if (authenticated && !isAuthPath(pathname)) navigation.clear();
    else if (!authenticated && !isAuthPath(pathname) && !isPrivatePath(pathname)) navigation.clear();
  }, [authenticated, navigation, pathname, target]);
  return (
    <Stack screenOptions={stackOptions}>
      <Stack.Screen name="(public)" options={{ headerShown: false }} />
      <Stack.Protected guard={authenticated} redirectTo={redirect}>
        <Stack.Screen name="(authenticated)" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Screen name="invalid-link" options={{ title: 'Lien invalide' }} />
      <Stack.Screen name="+not-found" options={{ title: 'Page introuvable' }} />
    </Stack>
  );
}
