import { Stack, useGlobalSearchParams } from 'expo-router';
import { stackOptions } from '../../src/theme/theme';
import { useSession } from '../../src/features/auth/SessionProvider';
import { routeHref, safeReturnPath } from '../../src/navigation/destinations';
import { AssistantTrigger } from '../../src/components/AssistantWidget';

export const unstable_settings = { anchor: 'index' };

export default function PublicLayout() {
  const { state, navigation } = useSession();
  const { returnTo } = useGlobalSearchParams<{ returnTo?: string | string[] }>();
  const authenticated = state.user !== null && (state.status === 'authenticated' || state.status === 'refreshing');
  const target = returnTo === undefined ? navigation.peek() : safeReturnPath(returnTo);
  const redirect = routeHref({ path: target ?? '/profile' });
  return (
    <Stack screenOptions={{ ...stackOptions, headerRight: () => <AssistantTrigger /> }}>
      <Stack.Screen name="index" options={{ title: 'RetroMarket', headerShown: false }} />
      <Stack.Protected guard={!authenticated} redirectTo={redirect}>
        <Stack.Screen name="login" options={{ title: '' }} />
        <Stack.Screen name="register" options={{ title: '' }} />
      </Stack.Protected>
      <Stack.Screen name="products/[id]" options={{ title: 'Détail du produit' }} />
    </Stack>
  );
}
