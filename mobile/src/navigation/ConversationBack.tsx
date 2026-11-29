import { useMemo } from 'react';
import { Stack } from 'expo-router';
import { ActionButton } from '../components/ActionButton';
import { useBackDestination } from './useBackDestination';

export function ConversationBack() {
  const back = useBackDestination('/conversations');
  const options = useMemo(() => ({
    headerBackVisible: false,
    headerLeft: () => <ActionButton label="Revenir aux conversations" variant="secondary" onPress={back} />,
  }), [back]);
  return <Stack.Screen options={options} />;
}
