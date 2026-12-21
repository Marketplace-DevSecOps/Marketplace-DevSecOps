import { useCallback, useSyncExternalStore } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppText } from '../../components/AppText';
import { ActionButton } from '../../components/ActionButton';
import { useRetryRemaining } from '../../hooks/useRetryRemaining';
import type { RealtimeSnapshot } from '../../services/realtime/realtimeManager';
import { useOptionalRealtime } from './RealtimeProvider';

const unavailable: RealtimeSnapshot = { active: false, status: 'offline', reason: 'inactive', desiredConversationId: null,
  joinedConversationId: null, error: null, historySynchronized: false };
const noopSubscribe = () => () => undefined;
export function ConversationTransport({ id, manageFocus = true }: { id: string; manageFocus?: boolean }) {
  const manager = useOptionalRealtime();
  const state = useSyncExternalStore(manager?.subscribe ?? noopSubscribe, manager?.getSnapshot ?? (() => unavailable), () => unavailable);
  const remaining = useRetryRemaining(state.error?.retryAt);
  useFocusEffect(useCallback(() => manageFocus && state.active ? manager?.watchConversation(id) : undefined, [id, manager, state.active, manageFocus]));
  const labels = { connected: 'Temps réel connecté', connecting: 'Connexion temps réel en cours',
    offline: 'Connexion interrompue.', error: 'Connexion temps réel indisponible' };
  return <>
    <AppText accessibilityLiveRegion="polite">{labels[state.status]}</AppText>
    {state.reason === 'mock' ? <AppText>Le transport temps réel n’est pas simulé dans ce mode.</AppText> : null}
    {state.error ? <AppText>{state.error.message}</AppText> : null}
    {state.joinedConversationId === id.toLowerCase() ? <AppText>Conversation rejointe pour cette connexion.</AppText> : null}
    <AppText>Une connexion rétablie ne garantit pas la récupération des messages manqués.</AppText>
    {manager && state.error ? <ActionButton label="Réessayer la connexion temps réel" disabled={remaining > 0}
      onPress={manager.retry} /> : null}
    {remaining > 0 ? <AppText>Nouvelle tentative possible dans {remaining} secondes.</AppText> : null}
  </>;
}
