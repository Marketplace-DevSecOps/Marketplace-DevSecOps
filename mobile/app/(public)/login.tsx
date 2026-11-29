import { Redirect } from 'expo-router';
import { useSession } from '../../src/features/auth/SessionProvider';
import { AccountForm } from '../../src/features/auth/AccountForm';

export default function LoginScreen() {
  const { state, login } = useSession();
  if (state.status === 'authenticated' || state.status === 'refreshing') return <Redirect href="/profile" />;
  return <AccountForm mode="login" submit={login} />;
}
