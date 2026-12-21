import { act, fireEvent, userEvent } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';
import { router } from 'expo-router';
import { navigationRoutes } from './helpers/navigationRoutes';
import { resolveIncomingLink } from '../navigation/incomingLinks';
import { ApiError } from '../services/errors';
import { deferred, dto, fixture, LOGIN_A, LOGIN_B, USER_A, USER_B } from './helpers/sessionFixture';
import type { MobileSessionDto } from '../schemas/api';
import { sessionService } from '../services/session';
import * as services from '../services';
import { MOCK_PRODUCTS } from '../services/mock/fixtures';

const id = '33333333-3333-4333-8333-333333333333';
const product = '/products/' + id;
const conversation = '/conversations/' + id;
function routes(f = fixture()) {
  return navigationRoutes(f.service);
}
async function login(body = LOGIN_A) {
  await fireEvent.changeText(screen.getByLabelText('Adresse e-mail'), body.email);
  await fireEvent.changeText(screen.getByLabelText('Mot de passe'), body.password);
  await userEvent.setup().press(screen.getByRole('button', { name: 'Se connecter' }));
}
async function back() {
  await act(async () => { if (router.canGoBack()) router.back(); });
}

it('retains a requested conversation across login and removes the authentication screens from Back', async () => {
  const f = fixture();
  await renderRouter(routes(f), { initialUrl: conversation });
  expect(screen).toHavePathnameWithParams('/login');
  expect(screen.queryByRole('header', { name: 'Conversation' })).toBeNull();
  await login();
  expect(screen).toHavePathname(conversation);
  expect(screen.getByRole('header', { name: 'Conversation' })).toBeVisible();
  await userEvent.setup().press(screen.getByRole('button', { name: 'Revenir aux conversations' }));
  expect(screen).toHavePathname('/conversations');
  expect(screen.queryByLabelText('Mot de passe')).toBeNull();
});

it('preserves the destination through the registration link and back to login', async () => {
  const f = fixture();
  await renderRouter(routes(f), { initialUrl: '/' });
  await userEvent.setup().press(screen.getByRole('link', { name: 'Mes conversations' }));
  expect(screen).toHavePathname('/login');
  await userEvent.setup().press(screen.getByRole('link', { name: 'Créer un compte' }));
  await userEvent.setup().press(screen.getByRole('link', { name: 'Aller à la connexion' }));
  await login();
  expect(screen).toHavePathname('/conversations');
});

it('drops an abandoned intention when the visitor returns to the catalogue', async () => {
  await renderRouter(routes(), { initialUrl: '/login?returnTo=%2Fconversations' });
  await userEvent.setup().press(screen.getByRole('link', { name: 'Consulter le catalogue' }));
  await userEvent.setup().press(screen.getByRole('link', { name: 'Se connecter' }));
  await login();
  expect(screen).toHavePathname('/profile');
});

it('returns to a public product after login and displays the validated simulated response', async () => {
  const api = services.createServices({ mode: 'mock', baseURL: 'https://mock.example.invalid/api/v1', timeoutMs: 1000 });
  jest.spyOn(services, 'getApiServices').mockReturnValue(api);
  await renderRouter(routes(), { initialUrl: product });
  expect(screen.getByRole('header', { name: MOCK_PRODUCTS[0]!.title })).toBeVisible();
  await userEvent.setup().press(screen.getByRole('link', { name: 'Contacter le vendeur' }));
  await login();
  expect(screen).toHavePathname(product);
  expect(screen.getByText(MOCK_PRODUCTS[0]!.description)).toBeVisible();
});

it.each([
  'https://evil.example.invalid/path', '//evil.example.invalid', '/login', '/profile?url=evil',
])('rejects the malicious return destination %s and uses the profile after login', async (target) => {
  await renderRouter(routes(), { initialUrl: '/' });
  await act(async () => { router.push({ pathname: '/login', params: { returnTo: target } }); });
  expect(screen.getByRole('alert', { name: 'Destination de retour ignorée' })).toBeVisible();
  expect(screen).toHavePathnameWithParams('/login');
  await login();
  expect(screen).toHavePathname('/profile');
});

it('rejects duplicate return parameters instead of choosing one', async () => {
  await renderRouter(routes(), { initialUrl: '/' });
  await act(async () => { router.push({ pathname: '/login', params: { returnTo: ['/profile', '/conversations'] } }); });
  expect(screen.getByRole('alert', { name: 'Destination de retour ignorée' })).toBeVisible();
  await login();
  expect(screen).toHavePathname('/profile');
});

it('waits for controlled restoration before opening a private destination', async () => {
  const f = fixture();
  const response = deferred<MobileSessionDto>();
  f.seed('fictitious-proof');
  f.auth.refresh.mockReturnValueOnce(response.promise);
  await renderRouter(routes(f), { initialUrl: conversation });
  expect(screen.getByLabelText(/Préparation de la session/)).toBeVisible();
  expect(screen.queryByRole('header', { name: 'Conversation' })).toBeNull();
  await act(async () => { response.resolve(dto(USER_A, 2)); await f.service.restore(); });
  expect(screen).toHavePathname(conversation);
  expect(screen.getByRole('header', { name: 'Conversation' })).toBeVisible();
});

it('sends a refused restored session to login without showing a private screen', async () => {
  const f = fixture();
  f.seed('fictitious-expired-proof');
  f.auth.refresh.mockRejectedValueOnce(new ApiError('unauthorized'));
  await renderRouter(routes(f), { initialUrl: conversation });
  expect(screen).toHavePathname('/login');
  expect(screen.queryByRole('header', { name: 'Conversation' })).toBeNull();
  await login();
  expect(screen).toHavePathname(conversation);
});

it('keeps the catalogue public when SecureStore fails, with private screens still closed', async () => {
  const f = fixture();
  f.store.read.mockRejectedValue(new Error('native error'));
  f.store.clear.mockRejectedValue(new Error('native error'));
  await renderRouter(routes(f), { initialUrl: '/' });
  expect(screen.getByRole('header', { name: 'Catalogue' })).toBeVisible();
  await userEvent.setup().press(screen.getByRole('link', { name: 'Mon profil' }));
  expect(screen.getByRole('alert', { name: 'Session indisponible' })).toBeVisible();
  await userEvent.setup().press(screen.getByRole('link', { name: 'Consulter le catalogue public' }));
  expect(screen).toHavePathname('/');
});

it('closes an expired private session, clears private state and cannot reopen it with Back', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  const cache = new Map([['private-draft', 'fictitious A data']]);
  f.service.registerPrivateCleanup(() => cache.clear());
  await renderRouter(routes(f), { initialUrl: conversation });
  f.advance(8 * 86400_000);
  await act(async () => { await expect(f.service.ensureFresh()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' }); });
  expect(screen).toHavePathname('/login');
  expect(cache.size).toBe(0);
  expect(screen.queryByRole('header', { name: 'Conversation' })).toBeNull();
  await back();
  expect(screen.queryByRole('header', { name: 'Conversation' })).toBeNull();
  expect(f.service.getSnapshot().user).toBeNull();
});

it('clears a private conversation and its intent on offline logout, then opens B only at the profile', async () => {
  const f = fixture();
  await f.service.login(LOGIN_A);
  f.auth.logout.mockRejectedValue(new ApiError('network'));
  const cleanup = jest.fn();
  f.service.registerPrivateCleanup(cleanup);
  await renderRouter(routes(f), { initialUrl: conversation });
  await userEvent.setup().press(screen.getByRole('button', { name: 'Options du compte' }));
  await userEvent.setup().press(screen.getByRole('button', { name: 'Se déconnecter' }));
  expect(screen).toHavePathnameWithParams('/login');
  expect(cleanup).toHaveBeenCalled();
  expect(screen.queryByRole('header', { name: 'Conversation' })).toBeNull();
  await login(LOGIN_B);
  expect(screen).toHavePathname('/profile');
  expect(screen.getByText(USER_B.email)).toBeVisible();
  expect(screen.queryByText(USER_A.email)).toBeNull();
  await back();
  expect(screen.queryByRole('header', { name: 'Conversation' })).toBeNull();
});

it('opens a simulated cold product link publicly and gives Back a catalogue anchor', async () => {
  const f = fixture();
  const url = resolveIncomingLink('secure-marketplace://products/' + id);
  await renderRouter(routes(f), { initialUrl: url });
  expect(screen).toHavePathname(product);
  expect(f.auth.login).not.toHaveBeenCalled();
  expect(f.auth.refresh).not.toHaveBeenCalled();
  await back();
  expect(screen).toHavePathname('/');
});

it.each([
  '/products/invalid',
  '/products/00000000-0000-0000-0000-000000000000',
])('refuses the malformed product route %s', async (url) => {
  await renderRouter(routes(), { initialUrl: '/' });
  await act(async () => { router.push(url as '/products/invalid'); });
  expect(screen.getByRole('alert', { name: 'Lien produit invalide' })).toBeVisible();
});

it('rejects an incoming product link with duplicate identifiers before routing', async () => {
  await renderRouter(routes(), { initialUrl: resolveIncomingLink(product + '?id=' + id + '&id=invalid') });
  expect(screen.getByRole('alert', { name: 'Lien invalide' })).toBeVisible();
  expect(screen.queryByRole('header', { name: 'Détail du produit' })).toBeNull();
});

it('keeps the public catalogue available with the default unconfigured real runtime', async () => {
  jest.replaceProperty(process, 'env', { ...process.env, EXPO_PUBLIC_API_MODE: 'real', EXPO_PUBLIC_API_URL: '' });
  await renderRouter(navigationRoutes(sessionService), { initialUrl: '/' });
  expect(screen.getByRole('header', { name: 'Catalogue' })).toBeVisible();
  await userEvent.setup().press(screen.getByRole('link', { name: 'Mon profil' }));
  expect(screen.getByRole('alert', { name: 'Session indisponible' })).toBeVisible();
});

it('shows a neutral error for a foreign native link and returns to the public catalogue', async () => {
  await renderRouter(routes(), { initialUrl: resolveIncomingLink('https://evil.example.invalid/products/' + id) });
  expect(screen.getByRole('alert', { name: 'Lien invalide' })).toBeVisible();
  await userEvent.setup().press(screen.getByRole('link', { name: 'Revenir au catalogue' }));
  expect(screen).toHavePathname('/');
});
