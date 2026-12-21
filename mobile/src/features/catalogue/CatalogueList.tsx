import { useRef, type ReactNode } from 'react';
import { FlatList, StyleSheet, View, useWindowDimensions } from 'react-native';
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
import { Brand } from '../../components/Brand';
import { AssistantTrigger } from '../../components/AssistantWidget';
import { catalogueColumns } from '../../theme/format';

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
  const { width, fontScale } = useWindowDimensions();
  const columns = catalogueColumns(width, fontScale);
  const offset = useRef(0);
  const list = useRef<FlatList>(null);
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
    : state.initialized ? <View style={styles.section}><EmptyState title="Aucun produit disponible" message="Aucune annonce ne correspond à votre recherche pour le moment." />
      <ActionButton label="Effacer les filtres" variant="secondary" onPress={form.reset} /></View>
    : null;
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <KeyboardPage><FlatList ref={list} key={columns} numColumns={columns} testID="catalogue-list" accessibilityLabel="Catalogue des produits"
        onScroll={event => { offset.current = event.nativeEvent.contentOffset.y; }} scrollEventThrottle={100}
        onLayout={() => { if (offset.current > 0) list.current?.scrollToOffset({ offset: offset.current, animated: false }); }}
        data={state.items} keyExtractor={(item) => item.id.toLowerCase()}
        renderItem={({ item }) => <View style={{ width: columns === 3 ? '33.333333%' : columns === 2 ? '50%' : '100%', paddingHorizontal: columns > 1 ? 6 : 0 }}><ProductCard product={item} /></View>}
        contentContainerStyle={[styles.content, { paddingHorizontal: width >= 600 ? 24 : 16 }]} ItemSeparatorComponent={Separator}
        columnWrapperStyle={columns > 1 ? styles.columns : undefined}
        ListHeaderComponent={<View style={styles.header}>
          <View style={styles.brand}><Brand /><AssistantTrigger /></View>
          <ServiceModeNotice /><SessionNotice />
          <CatalogueFilters form={form} loadCategories={loadCategories} source={source} waiting={state.searchPending} />
          {error?.scope === 'refresh' ? <View style={styles.section}>
            <CatalogueError error={error.value} label="Actualisation impossible" retry={retry} remaining={remaining} />
            <AppText>Les résultats précédents sont conservés.</AppText>
          </View> : null}
        </View>}
        ListEmptyComponent={empty ?? undefined} ListFooterComponent={<View style={styles.section}>{footer}
          <ActionButton label="Actualiser le catalogue" variant="secondary" disabled={state.searchPending || state.phase === 'initial' || state.phase === 'refresh' || remaining > 0} onPress={() => { void controller.refresh(); }} />
          {navigation}</View>} ListFooterComponentStyle={styles.footer}
        refreshing={state.phase === 'refresh'} onRefresh={() => { void controller.refresh(); }}
        onEndReachedThreshold={0.4} onEndReached={() => { void controller.loadMore(true); }}
        keyboardShouldPersistTaps="handled" /></KeyboardPage>
    </SafeAreaView>
  );
}
function Separator() { return <View style={styles.separator} />; }
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  content: { flexGrow: 1, paddingBottom: 24, width: '100%', maxWidth: 1080, alignSelf: 'center' },
  brand: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  columns: { marginHorizontal: -6 },
  header: { gap: 8, paddingBottom: 12 },
  section: { gap: theme.space.md },
  footer: { paddingTop: theme.space.lg, paddingBottom: theme.space.lg },
  separator: { height: theme.space.md },
});
