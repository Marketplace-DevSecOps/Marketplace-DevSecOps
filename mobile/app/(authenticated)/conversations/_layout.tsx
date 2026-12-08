import { Stack } from 'expo-router';
import { stackOptions } from '../../../src/theme/theme';

export const unstable_settings = { anchor: 'index' };
export default function ConversationsLayout() {
  return <Stack screenOptions={stackOptions}>
    <Stack.Screen name="index" options={{ title: 'Mes conversations' }} />
    <Stack.Screen name="[id]" options={{ title: 'Conversation' }} />
  </Stack>;
}
