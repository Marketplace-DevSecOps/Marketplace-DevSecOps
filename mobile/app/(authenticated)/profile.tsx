import { ActionLink } from '../../src/components/ActionLink';
import { ActionButton } from '../../src/components/ActionButton';
import { AppText } from '../../src/components/AppText';
import { PlaceholderScreen } from '../../src/components/PlaceholderScreen';
import { useSession } from '../../src/features/auth/SessionProvider';

export default function ProfileScreen() {
  const { state, logout } = useSession();
  return (
    <PlaceholderScreen title="Mon profil" description="Identité issue de la session validée. La modification du profil sera intégrée ensuite.">
      {state.user ? <><AppText>{state.user.displayName}</AppText><AppText>{state.user.email}</AppText></> : null}
      <ActionLink href="/conversations" label="Mes conversations" />
      <ActionLink href="/" label="Consulter le catalogue" />
      <ActionButton label="Se déconnecter" onPress={() => { void logout(); }} />
    </PlaceholderScreen>
  );
}
