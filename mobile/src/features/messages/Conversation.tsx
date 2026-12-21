import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { FlatList, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { KeyboardPage } from '../../components/KeyboardPage';
import { AppText } from '../../components/AppText';
import { ActionButton } from '../../components/ActionButton';
import { ActionLink } from '../../components/ActionLink';
import { FormField } from '../../components/FormField';
import { ServiceModeNotice } from '../../components/ServiceModeNotice';
import { ConversationBack } from '../../navigation/ConversationBack';
import { useSession } from '../auth/SessionProvider';
import { ConversationTransport } from '../realtime/ConversationTransport';
import { useOptionalRealtime } from '../realtime/RealtimeProvider';
import { getRealtimeManager } from '../../services/realtime/runtime';
import { useRetryRemaining } from '../../hooks/useRetryRemaining';
import { theme } from '../../theme/theme';
import { getConversationController } from './conversationRuntime';
import { canRetryMessage, type ConversationController } from './conversationController';
import { AccountMenu } from '../../components/AccountMenu';
import { IconButton } from '../../components/IconButton';

export function Conversation({ id }: { id: string }) {
  const { service, state } = useSession();
  const supplied = useOptionalRealtime();
  const manager = supplied ?? getRealtimeManager(service);
  if (!state.user || !['authenticated', 'refreshing'].includes(state.status)) return null;
  return <AccountConversation key={state.generation + ':' + state.user.id + ':' + id} id={id.toLowerCase()} manager={manager} service={service} userId={state.user.id} />;
}
function AccountConversation({ id, manager, service, userId }: { id: string; userId: string; manager: ReturnType<typeof getRealtimeManager>; service: ReturnType<typeof useSession>['service'] }) {
  const controller = useMemo(() => getConversationController(service, manager, id), [service, manager, id]);
  const transport = useSyncExternalStore(manager.subscribe, manager.getSnapshot, manager.getSnapshot);
  useFocusEffect(useCallback(() => {
    if (!transport.active) return;
    const release = controller.acquireFocus(); const leave = manager.watchConversation(id);
    return () => { leave(); release(); };
  }, [controller, id, manager, transport.active]));
  return <ConversationView controller={controller} userId={userId} transport={<ConversationTransport id={id} manageFocus={false} />} />;
}
export function ConversationView({ controller, userId, transport }: { controller: ConversationController; userId: string; transport?: React.ReactNode }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const remaining = useRetryRemaining(state.retryAt);
  const history = useRef<FlatList>(null);
  const atEnd = useRef(true);
  const previousCount = useRef(0);
  const [newMessages, setNewMessages] = useState(false);
  return <SafeAreaView style={styles.root} edges={['bottom', 'left', 'right']}>
    <KeyboardPage>
      <FlatList ref={history} style={styles.history} data={state.rows} keyExtractor={(row) => row.key} keyboardShouldPersistTaps="handled"
        onScroll={({ nativeEvent: event }) => {
          atEnd.current = event.contentSize.height - event.layoutMeasurement.height - event.contentOffset.y < 80;
          if (atEnd.current) setNewMessages(false);
        }} scrollEventThrottle={100}
        onContentSizeChange={() => {
          if (atEnd.current) history.current?.scrollToEnd({ animated: false });
          else if (state.rows.length > previousCount.current) setNewMessages(true);
          previousCount.current = state.rows.length;
        }}
        contentContainerStyle={styles.content} accessibilityLabel="Historique de la conversation"
        ListHeaderComponent={<View style={styles.stack}>
          <ServiceModeNotice /><View style={styles.heading}><AppText variant="section" style={{ flex: 1 }}>Conversation</AppText><AccountMenu />
            <IconButton icon="refresh" label="Actualiser les messages" disabled={state.loading || state.accessDenied || remaining > 0} onPress={() => { void controller.recover(); }} /></View>{transport}
          <ConversationBack /><ActionLink href="/conversations" label="Revenir aux conversations" replace />
          {state.loading ? <AppText accessibilityLiveRegion="polite">Chargement et récupération des messages…</AppText> : null}
          <AppText accessibilityLiveRegion="polite">{state.synchronized ? 'Historique rattrapé pour cette connexion.' : 'Historique en attente de synchronisation.'}</AppText>
          {state.error ? <><AppText accessibilityRole="alert">{state.error.message}</AppText>
            {!state.accessDenied ? <ActionButton label="Réessayer la récupération" disabled={remaining > 0 || state.loading} onPress={() => { void controller.recover(); }} /> : null}</> : null}
        </View>}
        ListEmptyComponent={state.initialized && !state.loading && !state.accessDenied ? <AppText>Aucun message pour le moment.</AppText> : undefined}
        renderItem={({ item }) => <View style={[styles.message, item.senderId === userId && styles.own]}>
          <AppText variant="label" style={item.senderId === userId && styles.ownText}>{item.senderId === userId ? 'Vous' : 'Autre participant'}</AppText>
          <AppText selectable style={item.senderId === userId && styles.ownText}>{item.body}</AppText>
          {item.createdAt ? <AppText variant="muted" style={item.senderId === userId && styles.ownText}>{new Date(item.createdAt).toLocaleTimeString('fr-MA', { hour: '2-digit', minute: '2-digit' })}</AppText> : null}
          <AppText variant="muted" style={item.senderId === userId && styles.ownText} accessibilityLiveRegion="polite">{item.status === 'confirmed' ? 'Confirmé par le serveur · n° ' + item.seq : item.status === 'pending' ? 'En attente de confirmation' : 'Échec de l’envoi'}</AppText>
          {item.error ? <AppText style={item.senderId === userId && styles.ownText} accessibilityRole="alert">{item.error.message}</AppText> : null}
          {item.status === 'failed' && canRetryMessage(item.error) ? <><AppText style={item.senderId === userId && styles.ownText}>Une coupure peut masquer un envoi déjà enregistré. La nouvelle tentative conserve le même identifiant.</AppText>
            <ActionButton label="Réessayer cet envoi" disabled={state.sending || remaining > 0 || state.accessDenied} onPress={() => { void controller.retrySend(item.clientMessageId); }} /></> : null}
        </View>} />
      {newMessages ? <ActionButton label="Voir les nouveaux messages" variant="secondary" onPress={() => { atEnd.current = true; setNewMessages(false); history.current?.scrollToEnd({ animated: false }); }} /> : null}
      <ScrollView style={styles.composerFrame} contentContainerStyle={styles.composer} keyboardShouldPersistTaps="handled">
        <FormField label="Message" value={state.draft} onChangeText={controller.setDraft} error={state.fieldError || undefined}
          hint="Texte brut, de 1 à 2 000 caractères." multiline maxLength={8000} editable={!state.accessDenied}
          style={styles.input} textAlignVertical="top" />
        {remaining > 0 ? <AppText>Nouvelle tentative possible dans {remaining} secondes.</AppText> : null}
        <ActionButton label="Envoyer le message" disabled={state.sending || state.accessDenied || remaining > 0 || !state.initialized}
          onPress={() => { void controller.submit(); }} />
      </ScrollView>
    </KeyboardPage>
  </SafeAreaView>;
}
const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: theme.colors.background }, content: { padding: 16, gap: 12 },
  history: { flex: 1, minHeight: 0 }, composerFrame: { flexGrow: 0, flexShrink: 1, maxHeight: '55%' },
  stack: { gap: 8 }, heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, composer: { padding: 12, gap: 8, borderTopWidth: 1, borderColor: theme.colors.border },
  input: { minHeight: 64, maxHeight: 120 }, message: { maxWidth: '92%', alignSelf: 'flex-start', padding: 12, gap: 6, backgroundColor: theme.colors.surface, borderRadius: 12 },
  own: { alignSelf: 'flex-end', backgroundColor: theme.colors.accent }, ownText: { color: theme.colors.onPrimary } });
