import { ActionLink } from '../../src/components/ActionLink';
import { View } from 'react-native';
import { useSession } from '../../src/features/auth/SessionProvider';
import { CatalogueList } from '../../src/features/catalogue/CatalogueList';
import { getApiServices } from '../../src/services';
import { configuredServiceMode } from '../../src/services/config';
import type { LoadProducts } from '../../src/features/catalogue/catalogueController';

const loadProducts: LoadProducts = async (query, options) => getApiServices().products.list(query, options);
export default function CatalogueScreen() {
  const { state } = useSession();
  const authenticated = state.user !== null && (state.status === 'authenticated' || state.status === 'refreshing');
  return <CatalogueList load={loadProducts} source={configuredServiceMode()} navigation={<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
    {!authenticated ? <><ActionLink href="/login" label="Se connecter" />
      <ActionLink href="/register" label="Créer un compte" /></> : null}
    <ActionLink href="/profile" label="Mon profil" hint={authenticated ? undefined : 'Une connexion est requise.'} />
    <ActionLink href="/conversations" label="Mes conversations" hint={authenticated ? undefined : 'Une connexion est requise.'} />
  </View>} />;
}
