import { createContext, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren, type ComponentRef } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useOptionalSession } from '../features/auth/SessionProvider';
import { getApiServices } from '../services';
import type { AssistantResponseDto } from '../schemas/api';
import { theme } from '../theme/theme';
import { ActionButton } from './ActionButton';
import { ActionLink } from './ActionLink';
import { AppText } from './AppText';
import { IconButton } from './IconButton';
import { FormField } from './FormField';
import { KeyboardPage } from './KeyboardPage';
import { ServiceModeNotice } from './ServiceModeNotice';

type AssistantItem = { role: 'assistant' | 'user'; text: string; result?: AssistantResponseDto };
const AssistantContext = createContext<((trigger?: ComponentRef<typeof Pressable> | null) => void) | null>(null);
export function AssistantTrigger() {
  const open = useContext(AssistantContext);
  const trigger = useRef<ComponentRef<typeof Pressable>>(null);
  return <IconButton ref={trigger} icon="assistant" label="Ouvrir l’assistant" onPress={() => open?.(trigger.current)} disabled={!open} />;
}
export function AssistantProvider({ children }: PropsWithChildren) {
  const session = useOptionalSession();
  const [open, setOpen] = useState(false);
  const trigger = useRef<ComponentRef<typeof Pressable> | null>(null);
  const close = () => { setOpen(false); requestAnimationFrame(() => trigger.current?.focus()); };
  return <AssistantContext.Provider value={element => { trigger.current = element ?? null; setOpen(true); }}>
    {children}
    <SessionAssistant key={`${session?.state.generation ?? 0}:${session?.state.user?.id ?? 'public'}`} open={open} close={close} />
  </AssistantContext.Provider>;
}
// Standalone wrapper retained for component tests and embedding outside the root layout.
export function AssistantWidget() { return <AssistantProvider><AssistantTrigger /></AssistantProvider>; }
function SessionAssistant({ open, close }: { open: boolean; close: () => void }) {
  const session = useOptionalSession();
  const request = useRef<AbortController | null>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => () => request.current?.abort(), []);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<AssistantItem[]>([
    { role: 'assistant', text: 'Bonjour ! Comment puis-je vous aider sur RetroMarket ?' },
  ]);
  const services = useMemo(() => getApiServices(), [session?.state.generation]);
  useEffect(() => {
    if (session?.state.user === null) setItems([{ role: 'assistant', text: 'Connectez-vous pour utiliser l’assistant RetroMarket.' }]);
  }, [session?.state.user]);
  const dismiss = () => { request.current?.abort(); request.current = null; setBusy(false); close(); };
  const send = async () => {
    const message = draft.trim();
    if (!message || [...message].length > 2000 || request.current) return;
    setDraft('');
    setItems(current => [...current, { role: 'user', text: message }]);
    if (!session?.state.user) {
      setItems(current => [...current, { role: 'assistant', text: 'Connectez-vous pour poser une question à l’assistant.' }]);
      return;
    }
    setBusy(true);
    const controller = new AbortController(); request.current = controller;
    try {
      const history = items.filter(item => item.role === 'user' || item.result).slice(-10)
        .map(item => ({ role: item.role, content: item.text }));
      const result = await services.assistant.chat(message, history, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setItems(current => [...current, { role: 'assistant', text: result.reply, result }]);
    } catch {
      if (controller.signal.aborted) return;
      setItems(current => [...current, { role: 'assistant', text: 'L’assistant est momentanément indisponible.' }]);
    } finally {
      if (!controller.signal.aborted) { request.current = null; setBusy(false); }
    }
  };
  return <Modal visible={open} animationType="none" onRequestClose={dismiss} onShow={() => input.current?.focus()}>
    <SafeAreaView style={styles.root} accessibilityViewIsModal>
      <View style={styles.header}><AppText variant="section" style={styles.heading}>Assistant RetroMarket</AppText>
        <IconButton icon="close" label="Fermer l’assistant" onPress={dismiss} /></View>
      <ServiceModeNotice />
      <KeyboardPage>
        <ScrollView contentContainerStyle={styles.messages} keyboardShouldPersistTaps="handled">
          {items.map((item, index) => <View key={`${item.role}-${index}`} style={[styles.message, item.role === 'user' && styles.userMessage]}>
            <AppText style={item.role === 'user' && styles.userText}>{item.text}</AppText>
            {item.result?.mode === 'mock' ? <AppText variant="label">SIMULATION DU FOURNISSEUR IA</AppText> : null}
            {item.result?.products.map(product => <ActionLink key={product.id} href={{ pathname: '/products/[id]', params: { id: product.id } }} label={product.title} onNavigate={dismiss} />)}
          </View>)}
          {!session?.state.user ? <ActionLink href="/login" label="Se connecter" onNavigate={dismiss} /> : null}
          {busy ? <AppText accessibilityLiveRegion="polite">Recherche en cours…</AppText> : null}
        </ScrollView>
        <View style={styles.composer}>
          <FormField ref={input} label="Question à l’assistant" value={draft} onChangeText={setDraft} maxLength={4000}
            style={{ maxHeight: 120 }} placeholder="Posez votre question…" multiline returnKeyType="send" onSubmitEditing={() => void send()} />
          <ActionButton label="Envoyer" onPress={() => void send()} disabled={busy || !draft.trim() || [...draft.trim()].length > 2000} />
        </View>
      </KeyboardPage>
    </SafeAreaView>
  </Modal>;
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background }, heading: { flex: 1 },
  header: { minHeight: 56, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 },
  messages: { padding: 16, gap: 12, flexGrow: 1 }, message: { alignSelf: 'flex-start', maxWidth: '92%', padding: 16, borderRadius: 12, backgroundColor: theme.colors.surface, gap: 8 },
  userMessage: { alignSelf: 'flex-end', backgroundColor: theme.colors.accent }, userText: { color: theme.colors.onPrimary },
  composer: { padding: 16, gap: 8, borderTopWidth: 1, borderTopColor: theme.colors.border },
});
