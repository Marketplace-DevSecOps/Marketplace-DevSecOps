import { act, render, screen, userEvent } from '@testing-library/react-native';
import { SessionProvider, useSession } from '../features/auth/SessionProvider';
import { RootNavigator } from '../navigation/RootNavigator';
import { SessionRecovery } from '../navigation/SessionRecovery';
import { AppText } from '../components/AppText';
import { SessionNotice } from '../components/SessionNotice';
import { ActionButton } from '../components/ActionButton';
import { deferred, fixture, LOGIN_A, LOGIN_B, USER_A, USER_B } from './helpers/sessionFixture';

function SessionProbe() {
  const { state, logout } = useSession();
  return <><AppText>{state.user?.displayName ?? state.status}</AppText><SessionNotice />
    <ActionButton label="Déconnexion test" onPress={() => { void logout(); }} /></>;
}

it('keeps private destinations closed while native storage is pending', async () => {
  const f = fixture();
  const pending = deferred<string | null>();
  f.store.read.mockReturnValueOnce(pending.promise);
  await render(<SessionProvider service={f.service}><SessionRecovery /></SessionProvider>);
  expect(screen.getByLabelText(/Préparation de la session/)).toBeVisible();
  expect(screen.queryByText('Mon profil')).toBeNull();
  await screen.unmount();
  await act(async () => { pending.resolve(null); await f.service.restore(); });
});

it('shows a neutral storage error and retries only when requested', async () => {
  const f = fixture();
  f.store.read.mockRejectedValue(new Error('internal fixture detail'));
  f.store.clear.mockRejectedValue(new Error('native failure'));
  await render(<SessionProvider service={f.service}><SessionRecovery /></SessionProvider>);
  expect(await screen.findByRole('alert', { name: 'Session indisponible' })).toBeVisible();
  expect(screen.queryByText('internal fixture detail')).toBeNull();
  expect(f.store.read).toHaveBeenCalledTimes(1);
  await userEvent.setup().press(screen.getByRole('button', { name: 'Réessayer' }));
  expect(f.store.clear.mock.calls.length).toBeGreaterThan(1);
  expect(await screen.findByRole('alert', { name: 'Session indisponible' })).toBeVisible();
});

it('unsubscribes from an old controller when the provider service changes', async () => {
  const a = fixture();
  const b = fixture();
  const pending = deferred<string | null>();
  a.store.read.mockReturnValueOnce(pending.promise);
  const view = await render(<SessionProvider service={a.service}><SessionProbe /></SessionProvider>);
  await view.rerender(<SessionProvider service={b.service}><SessionProbe /></SessionProvider>);
  expect(await screen.findByText('anonymous')).toBeVisible();
  await act(async () => { pending.resolve('stored-proof'); await a.service.restore(); });
  expect(a.service.getSnapshot().user).toEqual(USER_A);
  expect(screen.getByText('anonymous')).toBeVisible();
  expect(screen.queryByText(USER_A.displayName)).toBeNull();
});

it('removes identity on offline logout, reports the limit and displays only the following account', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  f.auth.logout.mockRejectedValue(new Error('offline'));
  await render(<SessionProvider service={f.service}><SessionProbe /></SessionProvider>);
  expect(screen.getByText(USER_A.displayName)).toBeVisible();
  await userEvent.setup().press(screen.getByRole('button', { name: 'Déconnexion test' }));
  expect(await screen.findByText(/La révocation serveur n.a pas pu être confirmée/)).toBeVisible();
  expect(screen.queryByText(USER_A.displayName)).toBeNull();
  await act(async () => { await f.service.login(LOGIN_B); });
  expect(screen.getByText(USER_B.displayName)).toBeVisible();
  expect(screen.queryByText(USER_A.displayName)).toBeNull();
});

it('keeps the mock revocation notice explicitly simulated', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  await render(<SessionProvider service={f.service}><SessionProbe /></SessionProvider>);
  await act(async () => { await f.service.logout(); });
  expect(screen.getByText(/Révocation simulée : le serveur réel n.est pas validé/)).toBeVisible();
});
