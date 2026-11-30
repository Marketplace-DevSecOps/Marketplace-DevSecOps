import type { ReactNode } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton } from '../../components/ActionButton';
import { AppText } from '../../components/AppText';
import { EmptyState, ErrorState, LoadingState } from '../../components/AsyncState';
import { ServiceModeNotice } from '../../components/ServiceModeNotice';
import { SessionNotice } from '../../components/SessionNotice';
import { theme } from '../../theme/theme';
import type { LoadProducts } from './catalogueController';
import type { ApiError, ServiceMode } from '../../services/errors';
import { useCatalogue } from './useCatalogue';
import { KeyboardPage } from '../../components/KeyboardPage';
import { ProductCard } from './ProductCard';
import { CatalogueFilters } from './CatalogueFilters';
import { useCatalogueFilters } from './useCatalogueFilters';
import { loadConfiguredCategories, type LoadCategories } from './useCategories';
import { useRetryRemaining } from './useRetryRemaining';

function CatalogueError({ error, label, retry, remaining }: {
  error: ApiError; label: string; retry: () => void; remaining: number;
}) {
  return <View style={styles.section}>
    <ErrorState title={label} message={error.message} />
    {remaining > 0 ? <AppText>Nouvelle tentative possible dans {remaining} secondes.</AppText> : null}
    <ActionButton label="Réessayer" disabled={remaining > 0} onPress={retry} />
  </View>;
}
export function CatalogueList({ load, source, navigation, loadCategories = loadConfiguredCategories }: {
  load: LoadProducts; source: ServiceMode; navigation?: ReactNode; loadCategories?: LoadCategories;
}) {
  const { state, controller } = useCatalogue(load, source);
  const form = useCatalogueFilters(controller);
  const remaining = useRetryRemaining(state.error?.value.retryAt);
  const retry = () => { void controller.retry(); };
  const error = state.error;
  const footer = state.phase === 'more' ? <LoadingState label="Chargement de la suite…" />
    : error?.scope === 'more' ? <CatalogueError error={error.value} label="Suite du catalogue indisponible" retry={retry} remaining={remaining} />
    : state.initialized && state.phase === 'idle' && !error && state.items.length > 0
      ? state.nextCursor === null
        ? <AppText accessibilityLiveRegion="polite">Fin du catalogue.</AppText>
        : <ActionButton label="Afficher plus de produits" onPress={() => { void controller.loadMore(); }} />
      : null;
  const empty = state.phase === 'initial' || state.phase === 'refresh'
    ? <LoadingState label={state.phase === 'refresh' ? 'Actualisation du catalogue…' : 'Chargement du catalogue…'} />
    : error?.scope === 'initial' ? <CatalogueError error={error.value} label="Catalogue indisponible" retry={retry} remaining={remaining} />
    : state.initialized ? <EmptyState title="Aucun produit disponible" message="Aucune annonce ne correspond au catalogue pour le moment." />
    : null;
  return (
    <SafeAreaView style={styles.safe} edges={['left', 'right', 'bottom']}>
      <KeyboardPage><FlatList testID="catalogue-list" accessibilityLabel="Catalogue des produits"
        data={state.items} keyExtractor={(item) => item.id.toLowerCase()}
        renderItem={({ item }) => <ProductCard product={item} />}
        contentContainerStyle={styles.content} ItemSeparatorComponent={Separator}
        ListHeaderComponent={<View style={styles.header}>
          <ServiceModeNotice /><SessionNotice />
          <AppText variant="title">Catalogue</AppText>
          <AppText variant="muted">Découvrez les annonces publiques.</AppText>
          {navigation}
          <CatalogueFilters form={form} loadCategories={loadCategories} source={source} waiting={state.searchPending} />
          <ActionButton label="Actualiser le catalogue" disabled={state.searchPending || state.phase === 'initial' || state.phase === 'refresh' || remaining > 0}
            accessibilityState={{ busy: state.phase === 'refresh' }}
            onPress={() => { void controller.refresh(); }} variant="secondary" />
          {error?.scope === 'refresh' ? <View style={styles.section}>
            <CatalogueError error={error.value} label="Actualisation impossible" retry={retry} remaining={remaining} />
            <AppText>Les résultats précédents sont conservés.</AppText>
          </View> : null}
        </View>}
        ListEmptyComponent={empty ?? undefined} ListFooterComponent={footer ?? undefined} ListFooterComponentStyle={styles.footer}
        refreshing={state.phase === 'refresh'} onRefresh={() => { void controller.refresh(); }}
        onEndReachedThreshold={0.4} onEndReached={() => { void controller.loadMore(true); }}
        keyboardShouldPersistTaps="handled" /></KeyboardPage>
    </SafeAreaView>
  );
}
function Separator() { return <View style={styles.separator} />; }
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  content: { flexGrow: 1, padding: theme.space.lg, width: '100%', maxWidth: 680, alignSelf: 'center' },
  header: { gap: theme.space.md, paddingBottom: theme.space.lg },
  section: { gap: theme.space.md },
  footer: { paddingTop: theme.space.lg, paddingBottom: theme.space.lg },
  separator: { height: theme.space.md },
});
