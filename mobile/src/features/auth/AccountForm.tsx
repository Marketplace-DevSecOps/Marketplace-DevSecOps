import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, AppState, Keyboard, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import type { z } from 'zod';
import { loginInput, registerInput, registrationFormInput } from '../../schemas/api';
import { ApiError } from '../../services/errors';
import { SecureStorageError } from '../../services/secureStorage';
import type { RequestOptions } from '../../services/http';
import { ActionButton } from '../../components/ActionButton';
import { ActionLink } from '../../components/ActionLink';
import { AppText } from '../../components/AppText';
import { ErrorState } from '../../components/AsyncState';
import { FormField } from '../../components/FormField';
import { Screen } from '../../components/Screen';
import { Brand } from '../../components/Brand';

type Props = ({
  mode: 'login'; submit: (body: z.output<typeof loginInput>) => Promise<unknown>; onSuccess?: () => void;
} | {
  mode: 'register'; submit: (body: z.output<typeof registerInput>, options: RequestOptions) => Promise<unknown>;
  onSuccess: () => void;
}) & { invalidDestination?: boolean };
type Field = 'displayName' | 'email' | 'password' | 'confirmation';
type Fields = Partial<Record<Field, string>>;
const blank = { displayName: '', email: '', password: '', confirmation: '' };
const labels: Record<Field, string> = {
  displayName: 'Nom public', email: 'Adresse e-mail', password: 'Mot de passe', confirmation: 'Confirmation du mot de passe',
};
function fieldMessage(field: Field, register: boolean, server = false) {
  if (server) return labels[field] + ' : valeur refusée par le serveur.';
  if (field === 'displayName') return 'Indiquez un nom de 1 à 50 caractères, sans caractère de contrôle.';
  if (field === 'email') return register ? 'Indiquez une adresse courriel valide (254 caractères maximum).' : 'Indiquez votre courriel (254 caractères maximum).';
  if (field === 'confirmation') return 'Les mots de passe ne correspondent pas.';
  return register ? 'Le mot de passe doit contenir entre 12 et 128 caractères.' : 'Le mot de passe doit contenir entre 1 et 128 caractères.';
}
function failureMessage(error: unknown, register: boolean) {
  if (error instanceof SecureStorageError) return 'Le stockage sécurisé est indisponible. La connexion ne peut pas être établie.';
  if (!(error instanceof ApiError)) return 'Le service est indisponible. Réessayez explicitement plus tard.';
  if (error.code === 'INVALID_CREDENTIALS' || error.kind === 'unauthorized') return 'Adresse e-mail ou mot de passe incorrect.';
  if (error.kind === 'conflict' && register) return 'Impossible de créer ce compte avec ces informations.';
  if (error.kind === 'rate_limited') return 'Trop de demandes. Respectez le délai du serveur avant de réessayer.';
  // ApiError.message is local. Raw server messages and native exceptions are never rendered.
  return error.message;
}

export function AccountForm(props: Props) {
  const register = props.mode === 'register';
  const [values, setValues] = useState(blank);
  const [fields, setFields] = useState<Fields>({});
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [retryAt, setRetryAt] = useState<number>();
  const [clock, setClock] = useState(Date.now);
  const mounted = useRef(true);
  const pending = useRef(false);
  const deadline = useRef<number | undefined>(undefined);
  const request = useRef<AbortController | null>(null);
  const inputs = useRef<Partial<Record<Field, ComponentRef<typeof TextInput> | null>>>({});
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const order: Field[] = register ? ['displayName', 'email', 'password', 'confirmation'] : ['email', 'password'];
  const remaining = retryAt === undefined ? 0 : Math.max(0, Math.ceil((retryAt - clock) / 1000));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background' || state === 'inactive') setValues(old => ({ ...old, password: '', confirmation: '' }));
      if (state === 'active') setClock(Date.now());
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; request.current?.abort(); };
  }, []);
  useEffect(() => {
    if (retryAt === undefined || retryAt <= Date.now()) return;
    const tick = setInterval(() => {
      const at = Date.now();
      setClock(at);
      if (at >= retryAt) clearInterval(tick);
    }, 250);
    return () => clearInterval(tick);
  }, [retryAt]);
  function edit(field: Field, value: string) {
    setValues((old) => ({ ...old, [field]: value }));
    setFields((old) => ({ ...old, [field]: undefined, ...(field === 'password' ? { confirmation: undefined } : {}) }));
  }
  function showFields(errors: Fields) {
    setFields(errors);
    const first = order.find((field) => errors[field]);
    if (first) {
      const field = inputs.current[first];
      field?.focus();
      if (field) scroll.current?.scrollResponderScrollNativeHandleToKeyboard?.(field, 80, true);
      AccessibilityInfo.announceForAccessibility(errors[first]!);
    }
  }
  async function submit() {
    // Also guards keyboard submission before React has rendered disabled=true.
    if (pending.current || (deadline.current ?? 0) > Date.now()) return;
    const parsed = register
      ? registrationFormInput.safeParse(values)
      : loginInput.safeParse({ email: values.email, password: values.password });
    if (!parsed.success) {
      const errors: Fields = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as Field;
        if (order.includes(field)) errors[field] = field === 'password' && register && [...values.password].length < 12
          ? 'Le mot de passe doit contenir au moins 12 caractères.' : fieldMessage(field, register);
      }
      showFields(errors);
      setFailure('Corrigez les champs indiqués avant de continuer.');
      return;
    }
    pending.current = true;
    setBusy(true);
    setFields({});
    setFailure(undefined);
    Keyboard.dismiss();
    request.current = new AbortController();
    try {
      const body = { email: parsed.data.email, password: parsed.data.password };
      if (props.mode === 'login') await props.submit(body);
      else await props.submit({ ...body, displayName: values.displayName.trim() }, { signal: request.current.signal });
      if (mounted.current) { setValues(blank); props.onSuccess?.(); }
    } catch (error: unknown) {
      if (!mounted.current || (error instanceof ApiError && error.kind === 'cancelled')) return;
      setFailure(failureMessage(error, register));
      if (error instanceof ApiError) {
        const errors: Fields = {};
        for (const issue of error.fields) {
          if (issue.location === 'body' && order.includes(issue.path as Field)) {
            errors[issue.path as Field] = fieldMessage(issue.path as Field, register, true);
          }
        }
        showFields(errors);
        deadline.current = error.retryAt;
        setRetryAt(error.retryAt);
        setClock(Date.now());
      }
    } finally {
      pending.current = false;
      request.current = null;
      if (mounted.current) { setValues((old) => ({ ...old, password: '', confirmation: '' })); setBusy(false); }
    }
  }
  return (
    <Screen scrollRef={scroll}>
        <Brand compact />
        <AppText variant="title">{register ? 'Créer mon compte' : 'Se connecter'}</AppText>
        {props.invalidDestination ? <ErrorState title="Destination de retour ignorée"
          message="La destination demandée n'est pas autorisée. La connexion ouvrira le profil." /> : null}
        {failure ? <ErrorState title={register ? 'Inscription impossible' : 'Connexion impossible'} message={failure} /> : null}
        {remaining > 0 ? <AppText>Nouvelle tentative possible dans {remaining} secondes.</AppText> : null}
        <View style={styles.fields} accessibilityState={{ busy }}>
          {order.map((field, index) => {
            const password = field === 'password' || field === 'confirmation';
            const last = index === order.length - 1;
            return <FormField key={field} ref={(input) => { inputs.current[field] = input; }}
              label={labels[field]} value={values[field]} error={fields[field]} editable={!busy}
              hint={field === 'password' && register ? (values.password && [...values.password].length < 12
                ? 'Mot de passe trop court. Vous avez saisi ' + [...values.password].length + ' caractère' + ([...values.password].length === 1 ? '' : 's') + ' sur les 12 requis.'
                : '12 à 128 caractères. Le mot de passe est utilisé exactement tel que saisi.') : undefined}
              onChangeText={(value) => edit(field, value)}
              autoCapitalize={field === 'displayName' ? 'words' : 'none'} autoCorrect={false}
              keyboardType={field === 'email' ? 'email-address' : 'default'} secureTextEntry={password}
              autoComplete={password ? (register ? 'new-password' : 'current-password') : field === 'email' ? 'email' : 'nickname'}
              maxLength={password ? 256 : field === 'displayName' ? 200 : 320}
              returnKeyType={last ? 'done' : 'next'} submitBehavior="submit"
              onSubmitEditing={() => { if (last) void submit(); else inputs.current[order[index + 1]!]?.focus(); }} />;
          })}
          <ActionButton label={busy ? (register ? 'Inscription en cours…' : 'Connexion en cours…') : register ? 'Créer mon compte' : 'Se connecter'}
            disabled={busy || remaining > 0} accessibilityState={{ busy }} onPress={() => { void submit(); }} />
        </View>
        {!busy ? <>
          <ActionLink href={register ? '/login' : '/register'} label={register ? 'Aller à la connexion' : 'Créer un compte'} />
          <ActionLink href="/" label="Consulter le catalogue" />
        </> : null}
    </Screen>
  );
}
const styles = StyleSheet.create({ fields: { gap: 16 } });
