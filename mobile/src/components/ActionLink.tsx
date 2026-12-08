import { Link, type Href } from 'expo-router';
import { ActionButton } from './ActionButton';
import { useOptionalSession } from '../features/auth/SessionProvider';
import { isPrivatePath, loginHref, routeHref, safeLink, safeReturnPath } from '../navigation/destinations';

export function ActionLink({ href, label, hint, replace = false }: { href: Href; label: string; hint?: string; replace?: boolean }) {
  const session = useOptionalSession();
  const link = safeLink(href);
  if (!link) return <ActionButton label={label} variant="secondary" disabled accessibilityHint="Destination indisponible." />;
  const authenticated = session?.state.user !== null && (session?.state.status === 'authenticated' || session?.state.status === 'refreshing');
  const target = isPrivatePath(link.path) && !authenticated ? loginHref(safeReturnPath(link.path)!) : routeHref(link);
  return (
    <Link href={target} replace={replace} withAnchor asChild>
      <ActionButton label={label} variant="secondary" accessibilityRole="link" accessibilityHint={hint} />
    </Link>
  );
}
