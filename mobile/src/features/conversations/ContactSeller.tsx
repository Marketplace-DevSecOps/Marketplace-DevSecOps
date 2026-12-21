import { useCallback, useEffect, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { ActionButton } from '../../components/ActionButton';
import { ActionLink } from '../../components/ActionLink';
import { AppText } from '../../components/AppText';
import { ErrorState } from '../../components/AsyncState';
import { useRetryRemaining } from '../../hooks/useRetryRemaining';
import { getApiServices } from '../../services';
import { ApiError, type ServiceMode } from '../../services/errors';
import type { createConversationsService } from '../../services/conversations';
import type { ProductDto } from '../../schemas/api';
import { routeHref, safeLink } from '../../navigation/destinations';
import { useOptionalSession, useSession } from '../auth/SessionProvider';
import { conversationView } from './conversationView';

export type CreateConversation = ReturnType<typeof createConversationsService>['create'];
const configuredCreate: CreateConversation = async (body, options) => getApiServices().conversations.create(body, options);
function ContactForAccount({ product, create, source }: { product: ProductDto; create: CreateConversation; source: ServiceMode }) {
  const { state, registerPrivateCleanup } = useSession();
  const identity = state.user!;
  const registration = useRef(registerPrivateCleanup); registration.current = registerPrivateCleanup;
  const current = useRef(state); current.current = state;
  const [busy, setBusy] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const remaining = useRetryRemaining(failure?.retryAt);
  const alive = useRef(true); const pending = useRef(false); const submitted = useRef(false);
  const request = useRef<AbortController | null>(null);
  useFocusEffect(useCallback(() => { submitted.current = false; setCompleted(false); }, []));
  useEffect(() => {
    alive.current = true;
    const clear = () => { alive.current = false; request.current?.abort(); pending.current = false;
      submitted.current = false; setCompleted(false); setBusy(false); setFailure(null); };
    const unregister = registration.current(clear);
    return () => { unregister(); alive.current = false; request.current?.abort(); };
  }, []);
  const own = product.seller.id.toLowerCase() === identity.id.toLowerCase();
  async function contact() {
    if (!alive.current || own || pending.current || submitted.current || (failure?.retryAt ?? 0) > Date.now()) return;
    const generation = state.generation;
    const userId = identity.id;
    pending.current = true; setBusy(true); setFailure(null);
    const abort = new AbortController(); request.current = abort;
    const valid = () => alive.current && !abort.signal.aborted && current.current.generation === generation
      && current.current.user?.id === userId && ['authenticated', 'refreshing'].includes(current.current.status);
    try {
      const result = await create({ productId: product.id }, { signal: abort.signal });
      if (!valid()) return;
      const view = conversationView(result, userId, source);
      if (view.productId.toLowerCase() !== product.id.toLowerCase() || view.role !== 'BUYER'
        || view.counterpart.id.toLowerCase() !== product.seller.id.toLowerCase()) throw new ApiError('invalid_response', { source });
      const link = safeLink({ pathname: '/conversations/[id]', params: { id: view.id } });
      if (!link) throw new ApiError('invalid_response', { source });
      submitted.current = true; setCompleted(true);
      router.push(routeHref(link));
    } catch (error: unknown) {
      if (valid()) setFailure(error instanceof ApiError ? error : new ApiError('network', { source }));
    } finally {
      if (valid()) { pending.current = false; setBusy(false); }
    }
  }
  const missing = failure?.kind === 'not_found';
  if (own) return <AppText accessibilityRole="status">C’est votre annonce</AppText>;
  return <>
    <ActionButton label="Contacter le vendeur" disabled={own || busy || completed || remaining > 0}
      accessibilityState={{ busy }} onPress={() => { void contact(); }}
      accessibilityHint={own ? 'Vous ne pouvez pas contacter votre propre annonce.' : 'Crée ou retrouve la conversation, sans envoyer de message.'} />
    {busy ? <AppText accessibilityLiveRegion="polite">Ouverture de la conversation…</AppText> : null}
    {failure ? <>
      <ErrorState title={missing ? 'Produit indisponible pour le contact' : 'Ouverture de conversation impossible'}
        message={missing ? 'Le produit est absent ou retiré du catalogue.' : failure.message} />
      {['timeout', 'network', 'invalid_response', 'server'].includes(failure.kind)
        ? <AppText>Le résultat peut être indéterminé. Consultez vos conversations avant de réessayer explicitement.</AppText> : null}
      <ActionLink href="/conversations" label="Consulter mes conversations" />
    </> : null}
    {remaining > 0 ? <AppText>Nouvelle tentative possible dans {remaining} secondes.</AppText> : null}
  </>;
}
export function ContactSeller({ product, create = configuredCreate, source }: {
  product: ProductDto; create?: CreateConversation; source: ServiceMode;
}) {
  const context = useOptionalSession(); const state = context?.state;
  if (!state?.user || !['authenticated', 'refreshing'].includes(state.status)) return <>
    <ActionLink variant="primary" label="Contacter le vendeur" href={{ pathname: '/login', params: { returnTo: '/products/' + product.id.toLowerCase() } }} />
    <AppText>Connectez-vous pour ouvrir une conversation.</AppText>
    <AppText variant="muted">Aucun message n’est envoyé automatiquement.</AppText>
  </>;
  return <ContactForAccount key={state.generation + ':' + state.user.id + ':' + product.id} product={product} create={create} source={source} />;
}
