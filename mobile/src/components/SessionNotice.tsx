import { useOptionalSession } from '../features/auth/SessionProvider';
import { AppText } from './AppText';

export function SessionNotice() {
  const context = useOptionalSession();
  const notice = context?.state.notice;
  if (!notice) return null;
  const messages = {
    configuration: "Configuration API manquante ou invalide. Configurez mobile/.env puis rechargez l'application.",
    storage: "Stockage sécurisé inaccessible. Aucun accès privé n'est autorisé.",
    expired: 'Session expirée. Reconnectez-vous.',
    invalid: 'Session refusée ou expirée. Reconnectez-vous.',
    unavailable: 'La session ne peut pas être vérifiée. Reconnectez-vous.',
    logout: 'Déconnexion locale effectuée.',
    cleanup: 'Le nettoyage privé doit réussir avant une nouvelle connexion.',
    previous_session: "La révocation d'une session précédente ne peut pas être confirmée.",
  };
  const result = notice.logout;
  return (
    <>
      <AppText accessibilityRole="alert">{messages[notice.reason]}</AppText>
      {notice.reason === 'logout' && !result ? <AppText>Vérification de l’effacement et de la révocation en cours.</AppText> : null}
      {result?.revocation === 'unconfirmed' ? <AppText>La révocation serveur n’a pas pu être confirmée.</AppText> : null}
      {result?.revocation === 'simulated' ? <AppText>Révocation simulée : le serveur réel n’est pas validé.</AppText> : null}
      {result && !result.storageCleared ? <AppText>L’effacement du stockage sécurisé n’est pas confirmé.</AppText> : null}
      {result && !result.privateCleanupComplete ? <AppText>Un nettoyage privé a échoué ; les vues privées restent fermées.</AppText> : null}
    </>
  );
}
