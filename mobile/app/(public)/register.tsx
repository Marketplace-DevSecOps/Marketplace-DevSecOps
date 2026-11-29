import { Redirect, router } from 'expo-router';
import { AccountForm } from '../../src/features/auth/AccountForm';
import { useSession } from '../../src/features/auth/SessionProvider';
import { getApiServices } from '../../src/services';

export default function RegisterScreen() {
  const { state } = useSession();
  if (state.status === 'authenticated' || state.status === 'refreshing') return <Redirect href="/profile" />;
  return <AccountForm mode="register" submit={(body, options) => getApiServices().auth.register(body, options)}
    onSuccess={() => router.replace('/login')} />;
}
