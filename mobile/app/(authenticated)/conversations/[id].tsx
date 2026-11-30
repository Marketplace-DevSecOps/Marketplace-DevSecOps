import { useLocalSearchParams, usePathname } from 'expo-router';
import { ActionLink } from '../../../src/components/ActionLink';
import { Conversation } from '../../../src/features/messages/Conversation';
import { ErrorState } from '../../../src/components/AsyncState';
import { Screen } from '../../../src/components/Screen';
import { isRouteId } from '../../../src/navigation/routeId';
import { safePath } from '../../../src/navigation/destinations';
import { LogoutButton } from '../../../src/components/LogoutButton';
import { ConversationBack } from '../../../src/navigation/ConversationBack';


export default function ConversationScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const { id } = params;
  const path = safePath(usePathname());
  if (!isRouteId(id) || path !== '/conversations/' + id.toLowerCase() || Object.keys(params).some((key) => key !== 'id')) return (
    <Screen>
      <ConversationBack />
      <ErrorState title="Lien de conversation invalide" message="L’identifiant de la conversation n’est pas valide." />
      <ActionLink href="/conversations" label="Revenir aux conversations" replace />
      <LogoutButton />
    </Screen>
  );
  return <Conversation id={id} />;
}
