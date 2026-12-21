import { useSession } from '../features/auth/SessionProvider';
import { ActionButton } from './ActionButton';

export function LogoutButton() {
  const { logout } = useSession();
  return <ActionButton label="Se déconnecter" variant="secondary" onPress={() => { void logout(); }} />;
}
