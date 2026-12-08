import { useForegroundEffect } from '../../hooks/useForegroundEffect';
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton } from '../../components/ActionButton';
import { ActionLink } from '../../components/ActionLink';
import { AppText } from '../../components/AppText';
import { EmptyState, ErrorState, LoadingState } from '../../components/AsyncState';
import { LogoutButton } from '../../components/LogoutButton';
import { ServiceModeNotice } from '../../components/ServiceModeNotice';
import { SessionNotice } from '../../components/SessionNotice';
import { Screen } from '../../components/Screen';
import { useRetryRemaining } from '../../hooks/useRetryRemaining';
import { getApiServices } from '../../services';
import { configuredServiceMode } from '../../services/config';
import type { ServiceMode } from '../../services/errors';
import { theme } from '../../theme/theme';
import { useSession } from '../auth/SessionProvider';
import { createConversationsController, type LoadConversations } from './conversationsController';

const configuredLoad: LoadConversations = async (query, options) => getApiServices().conversations.list(query, options);
function AccountConversations({ load, userId, source }: { load: LoadConversations; userId: string; source: ServiceMode }) {
  const { registerPrivateCleanup } = useSession();
  const register = useRef(registerPrivateCleanup); register.current = registerPrivateCleanup;
  const controller = useMemo(() => createConversationsController(load, userId, source), [load, userId, source]);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { const unregister = register.current(controller.stop);
    return () => { unregister(); controller.stop(); }; }, [controller]);
  useForegroundEffect(useCallback(() => { void controller.start(); return controller.pause; }, [controller]));
  const remaining = useRetryRemaining(state.error?.value.retryAt);
  const error = state.error;
  const errorPanel = error ? <View style={styles.section}>
    <ErrorState title={error.scope === 'more' ? 'Suite des conversations indisponible' : 'Conversations indisponibles'} message={error.value.message} />
    {remaining > 0 ? <AppText>Nouvelle tentative possible dans {remaining} secondes.</AppText> : null}
    <ActionButton label="Réessayer les conversations" disabled={remaining > 0} onPress={() => { void controller.retry(); }} />
  </View> : null;
  const footer = state.phase === 'more' ? <LoadingState label="Chargement des conversations suivantes…" />
    : error?.scope === 'more' ? errorPanel : !error && state.phase === 'idle' && state.items.length > 0
      ? state.nextCursor ? <ActionButton label="Afficher plus de conversations" onPress={() => { void controller.more(); }} />
        : <AppText>Fin des conversations.</AppText> : null;
  return <SafeAreaView style={styles.safe} edges={['left', 'right', 'bottom']}>
    <FlatList testID="conversations-list" accessibilityLabel="Conversations du compte connecté"
      data={state.items} keyExtractor={(item) => item.id.toLowerCase()} contentContainerStyle={styles.content}
      ListHeaderComponent={<View style={styles.section}><ServiceModeNotice /><SessionNotice />
        <AppText variant="title">Mes conversations</AppText>
        <ActionLink href="/" label="Consulter le catalogue" /><LogoutButton />
        <ActionButton label="Actualiser les conversations" variant="secondary" disabled={state.phase === 'initial' || state.phase === 'refresh' || remaining > 0}
          onPress={() => { void controller.refresh(); }} />
        {error?.scope !== 'more' ? errorPanel : null}
      </View>}
      ListEmptyComponent={state.phase === 'initial' || state.phase === 'refresh' ? <LoadingState label="Chargement des conversations…" />
        : state.initialized && !error ? <EmptyState title="Aucune conversation" message="Ouvrez un produit pour contacter son vendeur." /> : undefined}
      ListFooterComponent={footer ?? undefined} ListFooterComponentStyle={styles.section}
      renderItem={({ item }) => <View style={styles.card}>
        <ActionLink href={{ pathname: '/conversations/[id]', params: { id: item.id } }} label={'Conversation avec ' + item.counterpart.displayName} />
        <AppText>{item.role === 'BUYER' ? 'Vous êtes acheteur.' : 'Vous êtes vendeur.'}</AppText>
        <AppText numberOfLines={2}>{item.preview}</AppText>
      </View>}
      refreshing={state.phase === 'refresh'} onRefresh={() => { void controller.refresh(); }}
      onEndReachedThreshold={0.4} onEndReached={() => { void controller.more(true); }} />
  </SafeAreaView>;
}
export function ConversationsList({ load = configuredLoad, source = configuredServiceMode() }: { load?: LoadConversations; source?: ServiceMode }) {
  const { state } = useSession();
  if (!state.user || !['authenticated', 'refreshing'].includes(state.status)) return <Screen>
    <ErrorState title="Connexion requise" message="Une session validée est nécessaire pour consulter vos conversations." />
    <ActionLink href="/login" label="Se connecter" />
  </Screen>;
  return <AccountConversations key={state.generation + ':' + state.user.id} userId={state.user.id} load={load} source={source} />;
}
const styles = StyleSheet.create({ safe: { flex: 1, backgroundColor: theme.colors.background },
  content: { flexGrow: 1, padding: theme.space.lg, gap: theme.space.md, width: '100%', maxWidth: 680, alignSelf: 'center' },
  section: { gap: theme.space.md }, card: { gap: theme.space.sm, padding: theme.space.md,
    borderRadius: theme.radius, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border },
});
