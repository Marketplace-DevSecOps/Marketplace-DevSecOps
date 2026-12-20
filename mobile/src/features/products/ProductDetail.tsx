import { ActionButton } from '../../components/ActionButton';
import { ActionLink } from '../../components/ActionLink';
import { AppText } from '../../components/AppText';
import { ProductImages } from '../../components/ProductImages';
import { ErrorState, LoadingState } from '../../components/AsyncState';
import { LogoutButton } from '../../components/LogoutButton';
import { Screen } from '../../components/Screen';
import { useRetryRemaining } from '../../hooks/useRetryRemaining';
import { useOptionalSession } from '../auth/SessionProvider';
import { loadConfiguredCategories, useCategories, type LoadCategories } from '../catalogue/useCategories';
import { configuredServiceMode } from '../../services/config';
import type { ServiceMode } from '../../services/errors';
import { loadConfiguredProduct, useProduct, type LoadProduct } from './useProduct';
import { ContactSeller, type CreateConversation } from '../conversations/ContactSeller';

function ProductCategory({ id, load, source }: { id: string; load: LoadCategories; source: ServiceMode }) {
  const categories = useCategories(load, source);
  const remaining = useRetryRemaining(categories.error?.retryAt);
  const category = categories.items.find((item) => item.id.toLowerCase() === id.toLowerCase());
  if (categories.loading) return <LoadingState label="Chargement de la catégorie…" />;
  if (categories.error) return <>
    <ErrorState title="Catégorie indisponible" message={categories.error.message} />
    {remaining > 0 ? <AppText>Nouvelle tentative possible dans {remaining} secondes.</AppText> : null}
    <ActionButton label="Réessayer la catégorie" disabled={remaining > 0} onPress={categories.retry} />
  </>;
  return <AppText>Catégorie : {category?.label ?? 'Non disponible dans la liste publique.'}</AppText>;
}
export function ProductDetail({ id, load = loadConfiguredProduct, loadCategories = loadConfiguredCategories,
  source = configuredServiceMode(), createConversation }: {
  id: string; load?: LoadProduct; loadCategories?: LoadCategories; source?: ServiceMode; createConversation?: CreateConversation;
}) {
  const context = useOptionalSession();
  const state = context?.state;
  const authenticated = state?.user !== null && state?.user !== undefined
    && (state.status === 'authenticated' || state.status === 'refreshing');
  const result = useProduct(id, load, source);
  const remaining = useRetryRemaining(result.error?.retryAt);
  const product = result.product;
  const missing = result.error?.kind === 'not_found';
  const refused = result.error?.kind === 'forbidden' || result.error?.kind === 'unauthorized';
  const owner = authenticated && product?.seller.id.toLowerCase() === state?.user?.id.toLowerCase();
  return <Screen>
    <AppText variant="title">Détail du produit</AppText>
    {result.loading ? <LoadingState label="Chargement du produit…" /> : null}
    {result.error ? <>
      <ErrorState title={missing ? 'Produit indisponible' : refused ? 'Accès au produit refusé' : 'Chargement du produit impossible'}
        message={missing ? 'Ce produit est absent ou a été retiré du catalogue.' : result.error.message} />
      {remaining > 0 ? <AppText>Nouvelle tentative possible dans {remaining} secondes.</AppText> : null}
      <ActionButton label="Réessayer le produit" disabled={remaining > 0} onPress={result.retry} />
    </> : null}
    {product ? <>
      <AppText variant="title">{product.title}</AppText>
      <ProductImages images={product.images} title={product.title} />
      <AppText variant="label" accessibilityLabel={'Prix : ' + product.price + ' ' + product.currency}>
        {product.price + ' ' + product.currency}
      </AppText>
      <ProductCategory id={product.categoryId} load={loadCategories} source={source} />
      <AppText>Vendeur : {product.seller.displayName}</AppText>
      <AppText variant="label">Description</AppText>
      <AppText selectable>{product.description}</AppText>
      {owner ? <AppText>Vous êtes le vendeur de cette annonce.</AppText> : null}
      <ContactSeller product={product} create={createConversation} source={source} />
      <AppText>Aucun message n’est envoyé automatiquement.</AppText>
      <ActionButton label="Actualiser le produit" variant="secondary" onPress={result.retry} />
    </> : null}
    {!authenticated ? <ActionLink href={{ pathname: '/login', params: { returnTo: '/products/' + id.toLowerCase() } }}
      label="Se connecter et revenir au produit" /> : null}
    <ActionLink href="/" label="Revenir au catalogue" replace />
    {authenticated ? <LogoutButton /> : null}
  </Screen>;
}
