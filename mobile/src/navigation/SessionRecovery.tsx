import { useSession } from '../features/auth/SessionProvider';
import { Screen } from '../components/Screen';
import { ErrorState, LoadingState } from '../components/AsyncState';
import { ActionLink } from '../components/ActionLink';

export function SessionRecovery() {
  const { state, retry } = useSession();
  if (state.status === 'restoring') return <Screen fullScreen><LoadingState label="Préparation de la session…" /></Screen>;
  return <Screen fullScreen>
    <ErrorState title="Session indisponible" message="La session ne peut pas être vérifiée. Réessayez pour continuer." onRetry={retry} />
    <ActionLink href="/" label="Consulter le catalogue public" replace />
  </Screen>;
}
