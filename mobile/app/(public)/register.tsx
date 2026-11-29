import { router } from 'expo-router';
import { AccountForm } from '../../src/features/auth/AccountForm';
import { useSession } from '../../src/features/auth/SessionProvider';
import { getApiServices } from '../../src/services';
import { SessionRecovery } from '../../src/navigation/SessionRecovery';
import { useReturnDestination } from '../../src/navigation/useReturnDestination';

export default function RegisterScreen() {
  const { state } = useSession();
  const rejected = useReturnDestination('/register');
  if (state.status === 'error') return <SessionRecovery />;
  return <AccountForm mode="register" invalidDestination={rejected} submit={(body, options) => getApiServices().auth.register(body, options)}
    onSuccess={() => router.replace('/login')} />;
}
