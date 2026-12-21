import { Stack } from 'expo-router';
import { stackOptions } from '../../src/theme/theme';
import { useSession } from '../../src/features/auth/SessionProvider';
import { AssistantTrigger } from '../../src/components/AssistantWidget';

export const unstable_settings = { anchor: 'profile' };

export default function AuthenticatedLayout() {
  const { state } = useSession();
  return (
    <Stack key={state.generation} screenOptions={{ ...stackOptions, headerRight: () => <AssistantTrigger /> }}>
      <Stack.Screen name="profile" options={{ title: 'Mon profil' }} />
      <Stack.Screen name="conversations" options={{ headerShown: false }} />
    </Stack>
  );
}
