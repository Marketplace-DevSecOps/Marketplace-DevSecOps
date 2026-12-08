import { useState } from 'react';
import { FlatList, Modal, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton } from '../../components/ActionButton';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/AsyncState';
import { FormField } from '../../components/FormField';
import { theme } from '../../theme/theme';
import { sorts } from './filters';
import type { useCatalogueFilters } from './useCatalogueFilters';
import { useCategories, type LoadCategories } from './useCategories';
import { useRetryRemaining } from './useRetryRemaining';
import type { ServiceMode } from '../../services/errors';

export function CatalogueFilters({ form, loadCategories, source, waiting }: {
  form: ReturnType<typeof useCatalogueFilters>; loadCategories: LoadCategories; source: ServiceMode; waiting: boolean;
}) {
  const categories = useCategories(loadCategories, source);
  const remaining = useRetryRemaining(categories.error?.retryAt);
  const [open, setOpen] = useState(false);
  const { draft, errors, edit } = form;
  const selected = categories.items.find((item) => item.id.toLowerCase() === draft.categoryId);
  function choose(categoryId: string) { setOpen(false); edit({ categoryId }); }
  return <View style={styles.fields}>
    <FormField label="Rechercher des produits" value={draft.q} onChangeText={(q) => edit({ q })}
      error={errors.q} hint="Titre ou description, 100 caractères maximum. Recherche après une pause dans la saisie."
      autoCapitalize="none" autoCorrect={false} autoComplete="off" returnKeyType="search" />
    <ActionButton variant="secondary" label={'Catégorie : ' + (selected?.label ?? (draft.categoryId ? 'Sélection précédente' : 'Toutes les catégories'))}
      onPress={() => setOpen(true)} accessibilityHint="Ouvre la liste des catégories disponibles." />
    {errors.categoryId ? <AppText accessibilityRole="alert">{errors.categoryId}</AppText> : null}
    {categories.loading ? <LoadingState label="Chargement des catégories…" /> : null}
    {categories.error ? <View style={styles.fields}>
      <ErrorState title="Catégories indisponibles" message={categories.error.message} />
      <AppText>La recherche reste disponible sans catégorie.</AppText>
      {remaining > 0 ? <AppText>Nouvelle tentative possible dans {remaining} secondes.</AppText> : null}
      <ActionButton label="Réessayer les catégories" disabled={remaining > 0} onPress={categories.retry} />
    </View> : null}
    <View style={styles.prices}>
      <View style={styles.price}><FormField label="Prix minimum (MAD)" value={draft.minPrice}
        onChangeText={(minPrice) => edit({ minPrice })} error={errors.minPrice}
        hint="Facultatif, par exemple 0,10." keyboardType="decimal-pad" autoComplete="off" /></View>
      <View style={styles.price}><FormField label="Prix maximum (MAD)" value={draft.maxPrice}
        onChangeText={(maxPrice) => edit({ maxPrice })} error={errors.maxPrice}
        hint="Facultatif, par exemple 300,00." keyboardType="decimal-pad" autoComplete="off" /></View>
    </View>
    <AppText variant="label">Trier les produits</AppText>
    <View accessibilityRole="radiogroup" accessibilityLabel="Tri des produits" style={styles.choices}>
      {sorts.map((sort) => <ActionButton key={sort.value} label={sort.label} accessibilityRole="radio"
        accessibilityState={{ checked: draft.sort === sort.value }}
        variant={draft.sort === sort.value ? 'primary' : 'secondary'} onPress={() => edit({ sort: sort.value })} />)}
    </View>
    {errors.sort ? <AppText accessibilityRole="alert">{errors.sort}</AppText> : null}
    <ActionButton label="Réinitialiser les filtres" variant="secondary" onPress={form.reset} />
    {waiting ? <AppText accessibilityLiveRegion="polite">{form.valid
      ? 'Recherche en attente…' : 'Corrigez les filtres indiqués pour lancer la recherche.'}</AppText> : null}
    <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
      <SafeAreaView style={styles.modal} accessibilityViewIsModal>
        <AppText variant="title">Choisir une catégorie</AppText>
        <ActionButton label="Fermer les catégories" variant="secondary" onPress={() => setOpen(false)} />
        {categories.loading ? <LoadingState label="Chargement des catégories…" /> : null}
        {categories.error ? <AppText>Les catégories sont indisponibles. Fermez cette fenêtre pour réessayer.</AppText> : null}
        <FlatList data={categories.items} keyExtractor={(item) => item.id.toLowerCase()}
          contentContainerStyle={styles.fields} accessibilityLabel="Catégories disponibles"
          ListHeaderComponent={<ActionButton label="Toutes les catégories" accessibilityRole="radio"
            accessibilityState={{ checked: draft.categoryId === '' }} onPress={() => choose('')} />}
          ListEmptyComponent={!categories.loading && !categories.error ? <AppText>Aucune catégorie disponible.</AppText> : undefined}
          renderItem={({ item }) => <ActionButton label={item.label} accessibilityRole="radio"
            accessibilityState={{ checked: draft.categoryId === item.id.toLowerCase() }}
            variant={draft.categoryId === item.id.toLowerCase() ? 'primary' : 'secondary'}
            onPress={() => choose(item.id.toLowerCase())} />} />
      </SafeAreaView>
    </Modal>
  </View>;
}
const styles = StyleSheet.create({
  fields: { gap: theme.space.md }, choices: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm },
  prices: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.md },
  price: { flexGrow: 1, flexBasis: 200 },
  modal: { flex: 1, backgroundColor: theme.colors.background, padding: theme.space.lg, gap: theme.space.md },
});
