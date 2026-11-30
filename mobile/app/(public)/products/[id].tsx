import { useLocalSearchParams, usePathname } from 'expo-router';
import { ActionLink } from '../../../src/components/ActionLink';
import { ErrorState } from '../../../src/components/AsyncState';
import { Screen } from '../../../src/components/Screen';
import { isRouteId } from '../../../src/navigation/routeId';
import { safePath } from '../../../src/navigation/destinations';
import { ProductDetail } from '../../../src/features/products/ProductDetail';

export default function ProductScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const { id } = params;
  const path = safePath(usePathname());
  if (!isRouteId(id) || path !== '/products/' + id.toLowerCase() || Object.keys(params).some((key) => key !== 'id')) return (
    <Screen>
      <ErrorState title="Lien produit invalide" message="L’identifiant du produit n’est pas valide." />
      <ActionLink href="/" label="Revenir au catalogue" replace />
    </Screen>
  );
  return <ProductDetail key={id.toLowerCase()} id={id.toLowerCase()} />;
}
