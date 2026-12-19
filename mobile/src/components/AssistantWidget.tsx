import { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useOptionalSession } from '../features/auth/SessionProvider';
import { getApiServices } from '../services';
import type { AssistantResponseDto } from '../schemas/api';
import { theme } from '../theme/theme';
import { ActionButton } from './ActionButton';
import { AppText } from './AppText';

type AssistantItem = { role: 'assistant' | 'user'; text: string; result?: AssistantResponseDto };

function AssistantIcon() {
  return (
    <View accessibilityElementsHidden style={styles.assistantIcon}>
      <View style={styles.assistantDots}>
        <View style={styles.assistantDot} />
        <View style={styles.assistantDot} />
        <View style={styles.assistantDot} />
      </View>
    </View>
  );
}

function CloseIcon() {
  return (
    <View accessibilityElementsHidden style={styles.closeIcon}>
      <View style={[styles.closeLine, styles.closeLineFirst]} />
      <View style={[styles.closeLine, styles.closeLineSecond]} />
    </View>
  );
}

export function AssistantWidget() {
  const session = useOptionalSession();
  return <SessionAssistant key={`${session?.state.generation ?? 0}:${session?.state.user?.id ?? 'public'}`} />;
}

function SessionAssistant() {
  const session = useOptionalSession();
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<AssistantItem[]>([
    { role: 'assistant', text: 'Bonjour ! Comment puis-je vous aider sur RetroMarket ?' },
  ]);
  const services = useMemo(() => getApiServices(), [session?.state.generation]);

  useEffect(() => {
    if (session?.state.user === null) setItems([{ role: 'assistant', text: 'Connectez-vous pour utiliser l’assistant RetroMarket.' }]);
  }, [session?.state.user]);

  const send = async () => {
    const message = draft.trim();
    if (!message || [...message].length > 2000 || request.current) return;
    setDraft('');
    setItems((current) => [...current, { role: 'user', text: message }]);
    if (!session?.state.user) {
      setItems((current) => [...current, { role: 'assistant', text: 'Connectez-vous pour poser une question à l’assistant.' }]);
      return;
    }
    setBusy(true);
    const controller = new AbortController();
    request.current = controller;
    try {
      const history = items.filter((item) => item.role === 'user' || item.result).slice(-10)
        .map((item) => ({ role: item.role, content: item.text }));
      const result = await services.assistant.chat(message, history, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setItems((current) => [...current, { role: 'assistant', text: result.reply, result }]);
    } catch {
      if (controller.signal.aborted) return;
      setItems((current) => [...current, { role: 'assistant', text: 'L’assistant est momentanément indisponible.' }]);
    } finally {
      if (!controller.signal.aborted) { request.current = null; setBusy(false); }
    }
  };

  return (
    <View pointerEvents="box-none" style={styles.root}>
      {open ? (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.panel}>
          <View style={styles.header}>
            <AppText variant="label" style={styles.headerText}>Assistant RetroMarket</AppText>
            <Pressable accessibilityRole="button" accessibilityLabel="Fermer l’assistant" onPress={() => setOpen(false)} style={styles.close}>
              <CloseIcon />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.messages} keyboardShouldPersistTaps="handled">
            {items.map((item, index) => (
              <View key={`${item.role}-${index}`} style={[styles.message, item.role === 'user' && styles.userMessage]}>
                <AppText style={[styles.messageText, item.role === 'user' && styles.userText]}>{item.text}</AppText>
                {item.result?.mode === 'mock' ? <AppText variant="label">SIMULATION DU FOURNISSEUR IA</AppText> : null}
                {item.result?.products.length ? <View style={styles.references}>{item.result.products.map((product) => <AppText key={product.id} variant="label" style={styles.reference}>{product.title}</AppText>)}</View> : null}
              </View>
            ))}
            {busy ? <AppText variant="muted">Je cherche…</AppText> : null}
          </ScrollView>
          <View style={styles.composer}>
            <TextInput accessibilityLabel="Question à l’assistant" value={draft} onChangeText={setDraft} maxLength={2000} placeholder="Posez votre question…" placeholderTextColor={theme.colors.muted} style={styles.input} returnKeyType="send" onSubmitEditing={() => void send()} />
            <ActionButton label="Envoyer" onPress={() => void send()} disabled={busy || draft.trim().length === 0} />
          </View>
        </KeyboardAvoidingView>
      ) : null}
      <Pressable accessibilityRole="button" accessibilityLabel={open ? 'Fermer l’assistant' : 'Ouvrir l’assistant'} accessibilityState={{ expanded: open }} onPress={() => setOpen((current) => !current)} style={styles.toggle}>
        <AssistantIcon />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', right: theme.space.md, bottom: theme.space.md, alignItems: 'flex-end', zIndex: 20 },
  panel: { width: 350, maxWidth: '92%', maxHeight: 500, overflow: 'hidden', borderRadius: theme.radius, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 14, elevation: 8 },
  header: { minHeight: 52, paddingHorizontal: theme.space.md, backgroundColor: theme.colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerText: { color: theme.colors.onPrimary },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  closeIcon: { width: 18, height: 18, alignItems: 'center', justifyContent: 'center' },
  closeLine: { position: 'absolute', width: 18, height: 2, borderRadius: 1, backgroundColor: theme.colors.onPrimary },
  closeLineFirst: { transform: [{ rotate: '45deg' }] },
  closeLineSecond: { transform: [{ rotate: '-45deg' }] },
  messages: { padding: theme.space.md, gap: theme.space.sm },
  message: { alignSelf: 'flex-start', maxWidth: '90%', padding: 10, borderRadius: 10, backgroundColor: '#EEF1F5' },
  userMessage: { alignSelf: 'flex-end', backgroundColor: theme.colors.primary, borderBottomRightRadius: 2 },
  messageText: { color: theme.colors.text, fontSize: 14, lineHeight: 20 },
  userText: { color: theme.colors.onPrimary },
  references: { marginTop: 8, gap: 4 },
  reference: { color: theme.colors.primary, fontSize: 12 },
  composer: { padding: theme.space.sm, gap: theme.space.sm, borderTopWidth: 1, borderTopColor: theme.colors.border },
  input: { minHeight: 44, borderWidth: 1, borderColor: theme.colors.inputBorder, borderRadius: 10, paddingHorizontal: 12, color: theme.colors.text, backgroundColor: theme.colors.surface },
  toggle: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.primary, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, elevation: 6 },
  assistantIcon: { width: 25, height: 20, borderWidth: 2, borderColor: theme.colors.onPrimary, borderRadius: 7, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  assistantDots: { flexDirection: 'row', gap: 3 },
  assistantDot: { width: 3, height: 3, borderRadius: 2, backgroundColor: theme.colors.onPrimary },
});
