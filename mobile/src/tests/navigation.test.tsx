import { renderRouter, screen, testRouter } from 'expo-router/testing-library';
import { router } from 'expo-router';
import { act, fireEvent, userEvent } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider } from '../features/auth/SessionProvider';
import { RootNavigator } from '../navigation/RootNavigator';
import { ApiError } from '../services/errors';
import { fixture, LOGIN_A, USER_A } from './helpers/sessionFixture';
import * as serviceModule from '../services';
import { MOCK_PASSWORD } from '../services/mock/fixtures';

function routes(f = fixture()) {
  return { appDir: './app', overrides: {
    _layout: () => <SafeAreaProvider><SessionProvider service={f.service}><RootNavigator /></SessionProvider></SafeAreaProvider>,
  } };
}

it.each(['/profile', '/conversations', '/conversations/00000000-0000-4000-8000-000000000001'])(
  'redirects the anonymous visitor away from %s',
  async (initialUrl) => {
    await renderRouter(routes(), { initialUrl });
    expect(screen).toHavePathname('/login');
    expect(screen.getByLabelText('Adresse courriel')).toBeVisible();
    expect(screen.queryByRole('header', { name: 'Conversation' })).toBeNull();
  },
);

it('keeps the public catalogue and registration reachable', async () => {
  await renderRouter(routes(), { initialUrl: '/' });
  expect(screen.getByRole('header', { name: 'Catalogue' })).toBeVisible();
  await userEvent.setup().press(screen.getByRole('link', { name: 'Créer un compte' }));
  expect(screen).toHavePathname('/register');
  await testRouter.back();
  expect(screen).toHavePathname('/');
});

it('rejects a malformed product link without displaying it as a product', async () => {
  await renderRouter(routes(), { initialUrl: '/products/invalid' });
  expect(screen.getByRole('alert', { name: 'Lien produit invalide' })).toBeVisible();
  await userEvent.setup().press(screen.getByRole('link', { name: 'Revenir au catalogue' }));
  expect(screen).toHavePathname('/');
});

it('renders the explicit fallback for an unknown destination', async () => {
  await renderRouter(routes(), { initialUrl: '/unknown-destination' });
  expect(screen.getByRole('alert', { name: 'Page introuvable' })).toBeVisible();
});

it('opens private placeholders with a validated controller double and rejects an invalid conversation link', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  await renderRouter(routes(f), { initialUrl: '/profile' });
  expect(screen).toHavePathname('/profile');
  expect(screen.getByText('Écran provisoire')).toBeVisible();
  await userEvent.setup().press(screen.getByRole('link', { name: 'Mes conversations' }));
  expect(screen).toHavePathname('/conversations');
  await testRouter.push('/conversations/invalid');
  expect(screen.getByRole('alert', { name: 'Lien de conversation invalide' })).toBeVisible();
});

it('closes the private route and removes identity from history on offline logout', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  f.auth.logout.mockRejectedValue(new ApiError('network'));
  await renderRouter(routes(f), { initialUrl: '/profile' });
  expect(screen.getByText(USER_A.email)).toBeVisible();
  await userEvent.setup().press(screen.getByRole('button', { name: 'Se déconnecter' }));
  expect(screen).toHavePathname('/login');
  expect(screen.queryByText(USER_A.email)).toBeNull();
  await act(async () => { router.push('/profile'); });
  expect(screen).toHavePathname('/login');
  expect(screen.queryByText(USER_A.displayName)).toBeNull();
});

it('submits credentials without persisting a password and opens a validated session', async () => {
  const f = fixture();
  await renderRouter(routes(f), { initialUrl: '/login' });
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Adresse courriel'), LOGIN_A.email);
  await user.type(screen.getByLabelText('Mot de passe'), LOGIN_A.password);
  await user.press(screen.getByRole('button', { name: 'Se connecter' }));
  expect(screen).toHavePathname('/profile');
  expect(f.store.write).toHaveBeenCalledWith(expect.stringContaining('test-refresh-'));
  expect(JSON.stringify(f.store.write.mock.calls)).not.toContain(LOGIN_A.password);
});

it('never opens a private route after a failed real-style login response', async () => {
  const f = fixture();
  f.auth.login.mockRejectedValue(new ApiError('not_found', { source: 'real' }));
  await renderRouter(routes(f), { initialUrl: '/login' });
  await act(async () => {
    await expect(f.service.login(LOGIN_A)).rejects.toMatchObject({ kind: 'not_found' });
  });
  expect(screen).toHavePathname('/login');
  expect(screen.queryByText(USER_A.email)).toBeNull();
});

it('navigates to login after a simulated registration without opening a session or passing secrets in the URL', async () => {
  const f = fixture();
  const api = serviceModule.createServices({ mode: 'mock', baseURL: 'https://mock.example.invalid/api/v1', timeoutMs: 15000 });
  jest.spyOn(serviceModule, 'getApiServices').mockReturnValue(api);
  const register = jest.spyOn(api.auth, 'register');
  await renderRouter(routes(f), { initialUrl: '/register' });
  await fireEvent.changeText(screen.getByLabelText('Nom public'), 'Inscrit fictif');
  await fireEvent.changeText(screen.getByLabelText('Adresse courriel'), 'inscrit@example.invalid');
  await fireEvent.changeText(screen.getByLabelText('Mot de passe'), MOCK_PASSWORD);
  await fireEvent.changeText(screen.getByLabelText('Confirmation du mot de passe'), MOCK_PASSWORD);
  await userEvent.setup().press(screen.getByRole('button', { name: 'Créer mon compte' }));
  expect(screen).toHavePathname('/login');
  expect(screen).toHavePathnameWithParams('/login');
  expect(f.service.getSnapshot().user).toBeNull();
  expect(f.store.write).not.toHaveBeenCalled();
  expect(f.auth.login).not.toHaveBeenCalled();
  expect(register).toHaveBeenCalledTimes(1);
  expect(register.mock.calls[0]![0]).not.toHaveProperty('confirmation');
  expect(screen.getByLabelText('Mot de passe')).toHaveProp('value', '');
});
