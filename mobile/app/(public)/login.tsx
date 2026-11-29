import { useSession } from '../../src/features/auth/SessionProvider';
import { AccountForm } from '../../src/features/auth/AccountForm';
import { SessionRecovery } from '../../src/navigation/SessionRecovery';
import { useReturnDestination } from '../../src/navigation/useReturnDestination';

export default function LoginScreen() {
  const { state, login } = useSession();
  const rejected = useReturnDestination('/login');
  if (state.status === 'error') return <SessionRecovery />;
  return <AccountForm mode="login" submit={login} invalidDestination={rejected} />;
}
