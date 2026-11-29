import { useLocalSearchParams, usePathname } from 'expo-router';
import { ActionLink } from '../../../src/components/ActionLink';
import { PlaceholderScreen } from '../../../src/components/PlaceholderScreen';
import { ErrorState } from '../../../src/components/AsyncState';
import { Screen } from '../../../src/components/Screen';
import { isRouteId } from '../../../src/navigation/routeId';
import { safePath } from '../../../src/navigation/destinations';
import { useSession } from '../../../src/features/auth/SessionProvider';

export default function ProductScreen() {
  const { state } = useSession();
  const authenticated = state.user !== null && (state.status === 'authenticated' || state.status === 'refreshing');
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const { id } = params;
  const path = safePath(usePathname());
  if (!isRouteId(id) || path !== '/products/' + id.toLowerCase() || Object.keys(params).some((key) => key !== 'id')) return (
    <Screen>
      <ErrorState title="Lien produit invalide" message="L’identifiant du produit n’est pas valide." />
      <ActionLink href="/" label="Revenir au catalogue" replace />
    </Screen>
  );
  return (
    <PlaceholderScreen title="Détail du produit" description="Le détail et le contact du vendeur seront raccordés au catalogue. La présence de cet écran ne confirme pas l’existence du produit.">
      {!authenticated ? <ActionLink href={{ pathname: '/login', params: { returnTo: '/products/' + id.toLowerCase() } }} label="Se connecter et revenir au produit" /> : null}
      <ActionLink href="/" label="Revenir au catalogue" replace />
    </PlaceholderScreen>
  );
}
