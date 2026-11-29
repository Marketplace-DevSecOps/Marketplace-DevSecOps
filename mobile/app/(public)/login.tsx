import { useEffect, useRef, useState } from 'react';
import { Redirect } from 'expo-router';
import { StyleSheet, TextInput, View } from 'react-native';
import { ActionLink } from '../../src/components/ActionLink';
import { ActionButton } from '../../src/components/ActionButton';
import { AppText } from '../../src/components/AppText';
import { ErrorState } from '../../src/components/AsyncState';
import { Screen } from '../../src/components/Screen';
import { useSession } from '../../src/features/auth/SessionProvider';
import { ApiError } from '../../src/services/errors';
import { theme } from '../../src/theme/theme';

export default function LoginScreen() {
  const { state, login } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const mounted = useRef(true);
  const submitting = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  if (state.status === 'authenticated' || state.status === 'refreshing') return <Redirect href="/profile" />;
  async function submit() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setFailed(false);
    try { await login({ email, password }); }
    catch (error: unknown) {
      if (mounted.current && !(error instanceof ApiError && error.kind === 'cancelled')) setFailed(true);
    } finally {
      submitting.current = false;
      if (mounted.current) { setPassword(''); setBusy(false); }
    }
  }
  return (
    <Screen>
      <AppText variant="title">Connexion</AppText>
      <View style={styles.fields}>
        <AppText variant="label">Adresse courriel</AppText>
        <TextInput accessibilityLabel="Adresse courriel" autoCapitalize="none" autoCorrect={false}
          autoComplete="email" keyboardType="email-address" value={email} onChangeText={setEmail}
          editable={!busy} maxLength={254} style={styles.input} />
        <AppText variant="label">Mot de passe</AppText>
        <TextInput accessibilityLabel="Mot de passe" secureTextEntry autoCapitalize="none" autoCorrect={false}
          autoComplete="current-password" value={password} onChangeText={setPassword}
          editable={!busy} maxLength={256} style={styles.input} />
        <ActionButton label={busy ? 'Connexion en cours…' : 'Se connecter'} disabled={busy} onPress={() => { void submit(); }} />
      </View>
      {failed ? <ErrorState title="Connexion impossible" message="Vérifiez vos informations et la disponibilité du service. Aucun accès privé n’a été ouvert." /> : null}
      <ActionLink href="/register" label="Créer un compte" />
      <ActionLink href="/" label="Consulter le catalogue" />
    </Screen>
  );
}
const styles = StyleSheet.create({
  fields: { gap: 12 },
  input: { minHeight: 48, padding: 12, fontSize: 16, color: theme.colors.text,
    backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderWidth: 1, borderRadius: 10 },
});
