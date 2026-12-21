import { useForegroundEffect } from '../../hooks/useForegroundEffect';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { theme } from '../../theme/theme';
import { ActionButton } from '../../components/ActionButton';
import { ActionLink } from '../../components/ActionLink';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/AsyncState';
import { FormField } from '../../components/FormField';
import { LogoutButton } from '../../components/LogoutButton';
import { Screen } from '../../components/Screen';
import { useRetryRemaining } from '../../hooks/useRetryRemaining';
import { getApiServices } from '../../services';
import { configuredServiceMode } from '../../services/config';
import type { ApiError, ServiceMode } from '../../services/errors';
import type { CurrentUserDto } from '../../schemas/api';
import { useSession } from '../auth/SessionProvider';
import { createProfileController, type ProfileServices } from './profileController';

const configuredUsers: ProfileServices = {
  getMe: async (options) => getApiServices().users.getMe(options),
  updateMe: async (body, options) => getApiServices().users.updateMe(body, options),
};
function ProfileForm({ users, identity, source }: {
  users: ProfileServices; identity: CurrentUserDto; source: ServiceMode;
}) {
  const { registerPrivateCleanup } = useSession();
  const register = useRef(registerPrivateCleanup);
  register.current = registerPrivateCleanup;
  const controller = useMemo(() => createProfileController(users, identity, source), [users, identity.id, identity.email, source]);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => {
    const unregister = register.current(controller.stop);
    return () => { unregister(); controller.stop(); };
  }, [controller]);
  useForegroundEffect(useCallback(() => { void controller.start(); return controller.pause; }, [controller]));
  const remaining = useRetryRemaining(Math.max(state.readError?.retryAt ?? 0, state.mutationError?.retryAt ?? 0) || undefined);
  const busy = state.phase !== 'idle';
  const [editing, setEditing] = useState(false);
  const denied = state.readError && ['unauthorized', 'forbidden'].includes(state.readError.kind);
  return <>
    {state.phase === 'loading' ? <LoadingState label="Chargement du profil…" /> : null}
    {state.readError ? <>
      <ErrorState title={denied ? 'Accès au profil refusé' : 'Profil indisponible'} message={state.readError.message} />
      <ActionButton label="Réessayer le profil" disabled={busy || remaining > 0} onPress={() => { void controller.reload(); }} />
    </> : null}
    {state.profile ? <>
      <View style={styles.identity}><View style={styles.initial}><AppText variant="section">{[...state.profile.displayName][0]?.toUpperCase()}</AppText></View>
        <AppText variant="section">{state.profile.displayName}</AppText></View>
      {!editing ? <ActionButton label="Modifier le nom public" variant="secondary" onPress={() => setEditing(true)} /> : <>
      <FormField label="Nom public" value={state.draft} onChangeText={controller.edit} error={state.fieldError}
        hint="Seul le nom public est modifiable : 1 à 50 caractères, sans caractère de contrôle."
        autoComplete="nickname" autoCapitalize="words" editable={state.phase !== 'saving'}
        returnKeyType="done" onSubmitEditing={() => { void controller.save(); }} />
      <ActionButton label="Enregistrer le nom public" disabled={busy || remaining > 0 || state.draft.trim() === state.profile.displayName}
        accessibilityState={{ busy: state.phase === 'saving' }} onPress={() => { void controller.save(); }} />
      <ActionButton label="Annuler" variant="secondary" disabled={state.phase === 'saving'} onPress={() => { controller.edit(state.profile!.displayName); setEditing(false); }} />
      </>}
      {state.phase === 'saving' ? <LoadingState label="Enregistrement du profil…" /> : null}
      {state.mutationError ? <>
        <ErrorState title="Modification non confirmée" message={state.mutationError.message} />
        <AppText>{mutationAdvice(state.mutationError)}</AppText>
      </> : null}
      {state.saved ? <AppText accessibilityRole="status" accessibilityLiveRegion="polite">Nom public enregistré.</AppText> : null}
      <ActionButton label="Recharger le profil" variant="secondary" disabled={busy || remaining > 0}
        onPress={() => { void controller.reload(); }} accessibilityHint="Relit les informations du serveur en conservant votre saisie." />
    </> : null}
    {remaining > 0 ? <AppText>Nouvelle tentative possible dans {remaining} secondes.</AppText> : null}
  </>;
}
const styles = StyleSheet.create({ identity: { alignItems: 'center', gap: 12 }, initial: { width: 72, height: 72, borderRadius: 36,
  alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.accentSurface } });
function mutationAdvice(error: ApiError) {
  return ['network', 'timeout', 'invalid_response', 'server', 'cancelled'].includes(error.kind)
    ? 'Le résultat peut être indéterminé. Rechargez le profil pour vérifier avant une nouvelle tentative. Votre saisie est conservée.'
    : 'Votre saisie est conservée. Corrigez le nom ou réessayez explicitement lorsque le serveur le permet.';
}
export function CurrentProfile({ users = configuredUsers, source = configuredServiceMode() }: {
  users?: ProfileServices; source?: ServiceMode;
}) {
  const { state } = useSession();
  const identity = state.user;
  const validated = identity !== null && (state.status === 'authenticated' || state.status === 'refreshing');
  return <Screen>
    <AppText variant="title">Mon profil</AppText>
    {validated ? <>
      <AppText variant="label">Courriel du compte connecté — lecture seule</AppText>
      <AppText>{identity.email}</AppText>
      <ProfileForm key={state.generation + ':' + identity.id} users={users} identity={identity} source={source} />
      <ActionLink href="/conversations" label="Mes conversations" />
      <ActionLink href="/" label="Consulter le catalogue" />
      <LogoutButton />
    </> : <>
      <ErrorState title="Connexion requise" message="Une session validée est nécessaire pour consulter le profil." />
      <ActionLink href="/login" label="Se connecter" />
    </>}
  </Screen>;
}
