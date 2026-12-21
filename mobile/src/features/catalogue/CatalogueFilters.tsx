import { useRef, useState, type ComponentRef } from 'react';
import { Modal, ScrollView, StyleSheet, View, TextInput, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton } from '../../components/ActionButton';
import { AppText } from '../../components/AppText';
import { ErrorState } from '../../components/AsyncState';
import { FormField } from '../../components/FormField';
import { Icon } from '../../components/Icon';
import { IconButton } from '../../components/IconButton';
import { KeyboardPage } from '../../components/KeyboardPage';
import { theme } from '../../theme/theme';
import { useFontsReady } from '../../theme/FontsProvider';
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
  const [open, setOpen] = useState<'filters' | 'categories' | null>(null);
  const fonts = useFontsReady(); const search = useRef<ComponentRef<typeof TextInput>>(null); const trigger = useRef<ComponentRef<typeof View>>(null);
  const { draft, errors, edit } = form;
  const selected = categories.items.find(item => item.id.toLowerCase() === draft.categoryId);
  const count = Number(Boolean(draft.categoryId)) + Number(Boolean(draft.minPrice)) + Number(Boolean(draft.maxPrice)) + Number(draft.sort !== 'newest');
  const close = () => { setOpen(null); trigger.current?.focus(); };
  return <View style={styles.fields}>
    <View style={styles.search}><Icon name="search" />
      <TextInput ref={search} accessibilityLabel="Rechercher des produits" accessibilityHint="Titre ou description, 100 caractères maximum."
        placeholder="Que cherchez-vous ?" placeholderTextColor={theme.colors.muted} value={draft.q}
        onChangeText={q => edit({ q })} autoCapitalize="none" autoCorrect={false} returnKeyType="search"
        style={[styles.searchInput, { fontFamily: fonts ? 'DMSans400' : theme.fonts.bodyFallback }]} />
      {draft.q ? <IconButton icon="close" label="Effacer la recherche" onPress={() => { edit({ q: '' }); search.current?.focus(); }} /> : null}
    </View>
    {errors.q ? <AppText accessibilityRole="alert" style={styles.error}>{errors.q}</AppText> : null}
    <View style={styles.tools}>
      <Pressable ref={trigger} accessibilityRole="button" accessibilityLabel={'Filtres' + (count ? ' : ' + count + ' critères' : '')}
        onPress={() => setOpen('filters')} style={styles.filter}><Icon name="filter" /><AppText variant="label">Filtres{count ? ' · ' + count : ''}</AppText></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={'Catégorie : ' + (selected?.label ?? (draft.categoryId ? 'Sélection précédente' : 'Toutes les catégories'))}
        onPress={() => setOpen('categories')} style={styles.category}>
        <AppText variant="muted" style={{ flexShrink: 1 }} numberOfLines={1}>{selected?.label ?? 'Toutes les catégories'}</AppText><Icon name="next" size={16} />
      </Pressable>
    </View>
    {categories.error ? <View style={styles.fields}><ErrorState title="Catégories indisponibles" message={categories.error.message} />
      <AppText variant="muted">La recherche reste disponible sans catégorie.</AppText>
      <ActionButton label="Réessayer les catégories" variant="secondary" disabled={remaining > 0} onPress={categories.retry} />
      {remaining > 0 ? <AppText>Nouvelle tentative possible dans {remaining} secondes.</AppText> : null}</View> : null}
    <View style={styles.section}><AppText variant="section">Catalogue</AppText>
      <Pressable accessibilityRole="button" accessibilityLabel="Modifier le tri" onPress={() => setOpen('filters')} style={styles.sort}>
        <AppText variant="muted">{sorts.find(s => s.value === draft.sort)?.label ?? 'Tri'}</AppText><Icon name="next" size={16} />
      </Pressable></View>
    {waiting ? <AppText variant="muted" accessibilityLiveRegion="polite">{form.valid ? 'Recherche en attente…' : 'Corrigez les filtres indiqués pour lancer la recherche.'}</AppText> : null}
    <Modal visible={open !== null} transparent animationType="none" onRequestClose={close} onDismiss={() => trigger.current?.focus()}>
      <View style={styles.scrim}><SafeAreaView style={styles.sheet} edges={['bottom','left','right']} accessibilityViewIsModal>
        <View style={styles.sheetHeader}><AppText variant="section" style={{ flex: 1 }}>{open === 'categories' ? 'Choisir une catégorie' : 'Affiner la recherche'}</AppText>
          <IconButton icon="close" label={open === 'categories' ? 'Fermer les catégories' : 'Fermer les filtres'} onPress={close} /></View>
        <KeyboardPage><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetContent}>
          {open === 'categories' ? <>
            <ActionButton label="Toutes les catégories" variant="secondary" accessibilityRole="radio" accessibilityState={{ checked: !draft.categoryId }} onPress={() => { edit({ categoryId: '' }); close(); }} />
            {categories.items.map(item => <ActionButton key={item.id} label={item.label} variant="secondary" accessibilityRole="radio"
              accessibilityState={{ checked: draft.categoryId === item.id.toLowerCase() }} onPress={() => { edit({ categoryId: item.id.toLowerCase() }); close(); }} />)}
            {!categories.loading && !categories.error && !categories.items.length ? <AppText>Aucune catégorie disponible.</AppText> : null}
          </> : <>
            <ActionButton label={'Catégorie : ' + (selected?.label ?? 'Toutes les catégories')} variant="secondary" onPress={() => setOpen('categories')} />
            <FormField label="Prix minimum (MAD)" value={draft.minPrice} onChangeText={minPrice => edit({ minPrice })} error={errors.minPrice} keyboardType="decimal-pad" hint="Facultatif, par exemple 0,10." />
            <FormField label="Prix maximum (MAD)" value={draft.maxPrice} onChangeText={maxPrice => edit({ maxPrice })} error={errors.maxPrice} keyboardType="decimal-pad" hint="Facultatif, par exemple 300,00." />
            <AppText variant="label">Trier les produits</AppText><View accessibilityRole="radiogroup" accessibilityLabel="Tri des produits" style={styles.fields}>
              {sorts.map(sort => <ActionButton key={sort.value} label={sort.label} accessibilityRole="radio" accessibilityState={{ checked: draft.sort === sort.value }}
                variant="secondary" onPress={() => edit({ sort: sort.value })} />)}
            </View>
            {errors.sort || errors.categoryId ? <AppText accessibilityRole="alert">{errors.sort ?? errors.categoryId}</AppText> : null}
            <ActionButton label="Réinitialiser les filtres" variant="secondary" onPress={form.reset} />
          </>}
        </ScrollView></KeyboardPage>
        <View style={styles.sheetFooter}><ActionButton label="Voir les annonces" disabled={!form.valid} onPress={close} /></View>
      </SafeAreaView></View>
    </Modal>
  </View>;
}
const styles = StyleSheet.create({
  fields: { gap: 8 }, error: { color: theme.colors.danger },
  search: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12, borderWidth: 1, borderColor: theme.colors.inputBorder, borderRadius: 8, backgroundColor: theme.colors.surface },
  searchInput: { flex: 1, minWidth: 0, minHeight: 48, paddingVertical: 10, fontSize: 16, lineHeight: 24, color: theme.colors.text },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  filter: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingRight: 12 },
  category: { flex: 1, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 4, minHeight: 48 },
  section: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
  sort: { minHeight: 48, flexDirection: 'row', gap: 4, alignItems: 'center' },
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: theme.colors.scrim },
  sheet: { backgroundColor: theme.colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, height: '85%', width: '100%', maxWidth: 640, alignSelf: 'center' },
  sheetHeader: { paddingLeft: 20, paddingRight: 8, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sheetContent: { padding: 20, gap: 16 }, sheetFooter: { padding: 16, borderTopWidth: 1, borderColor: theme.colors.border },
});
