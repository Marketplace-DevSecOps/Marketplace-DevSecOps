import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AxiosHeaders, type AxiosAdapter } from 'axios';
import { CurrentProfile } from '../features/profile/CurrentProfile';
import type { ProfileServices } from '../features/profile/profileController';
import { SessionProvider } from '../features/auth/SessionProvider';
import { createUsersService } from '../services/users';
import { createHttpClient } from '../services/http';
import { ApiError } from '../services/errors';
import type { CurrentUserDto, MobileSessionDto } from '../schemas/api';
import { deferred, dto, fixture, LOGIN_A, LOGIN_B, USER_A, USER_B, until } from './helpers/sessionFixture';

const users = () => ({
  getMe: jest.fn<ReturnType<ProfileServices['getMe']>, Parameters<ProfileServices['getMe']>>().mockResolvedValue(USER_A),
  updateMe: jest.fn<ReturnType<ProfileServices['updateMe']>, Parameters<ProfileServices['updateMe']>>()
    .mockImplementation(async (body) => ({ ...USER_A, displayName: body.displayName.trim() })),
});
const field = () => screen.getByLabelText(/^Nom public/);
const save = () => screen.getByRole('button', { name: 'Enregistrer le nom public' });
async function show(api: ProfileServices = users(), f = fixture()) {
  await f.service.login(LOGIN_A);
  const view = await render(<SessionProvider service={f.service}><CurrentProfile users={api} source="mock" /></SessionProvider>);
  if (screen.queryByRole('button', { name: 'Modifier le nom public' })) await fireEvent.press(screen.getByRole('button', { name: 'Modifier le nom public' }));
  return { f, view };
}

it('consults the current profile and exposes only its public name for editing', async () => {
  const api = users(); await show(api);
  expect(screen.getByText(USER_A.email)).toBeVisible();
  expect(field()).toHaveProp('value', USER_A.displayName);
  expect(screen.getAllByLabelText(/^Nom public/)).toHaveLength(1);
  expect(screen.queryByDisplayValue(USER_A.email)).toBeNull();
  expect(screen.queryByLabelText(/Rôle|Propriétaire|Identifiant|Statut|Date de création/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeVisible();
  expect(save()).toBeDisabled();
  await fireEvent.changeText(field(), ' Nouveau nom fictif ');
  await fireEvent.press(save());
  expect(api.updateMe.mock.calls[0]![0]).toEqual({ displayName: 'Nouveau nom fictif' });
  expect(screen.getByText('Nom public enregistré.')).toBeVisible();
  expect(field()).toHaveProp('value', 'Nouveau nom fictif');
});

it('blocks repeated submits while the explicit mutation is pending', async () => {
  const api = users(); const pending = deferred<CurrentUserDto>(); api.updateMe.mockReturnValueOnce(pending.promise);
  await show(api); await fireEvent.changeText(field(), 'Nouveau nom');
  await fireEvent.press(save()); await fireEvent.press(save());
  await fireEvent(field(), 'submitEditing');
  expect(save()).toBeDisabled(); expect(api.updateMe).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Nom public enregistré.')).toBeNull();
  await act(async () => { pending.resolve({ ...USER_A, displayName: 'Nouveau nom' }); });
  expect(screen.getByText('Nom public enregistré.')).toBeVisible();
});

it('associates invalid name and server validation errors with the only editable field', async () => {
  const api = users(); await show(api);
  await fireEvent.changeText(field(), '  '); await fireEvent.press(save());
  expect(api.updateMe).not.toHaveBeenCalled();
  expect(field().props.accessibilityLabel).toContain('Erreur');
  api.updateMe.mockRejectedValueOnce(new ApiError('validation', { fields: [{
    location: 'body', path: 'displayName', code: 'custom', message: 'Valeur invalide.',
  }] }));
  await fireEvent.changeText(field(), 'Saisie conservée'); await fireEvent.press(save());
  expect(field()).toHaveProp('value', 'Saisie conservée');
  expect(screen.getByRole('alert', { name: 'Ce nom public a été refusé par le serveur.' })).toBeVisible();
  expect(screen.queryByText('Nom public enregistré.')).toBeNull();
});

it('preserves non-sensitive input on a timeout, verifies with GET and never repeats PATCH automatically', async () => {
  const api = users(); api.updateMe.mockRejectedValueOnce(new ApiError('timeout'));
  await show(api); await fireEvent.changeText(field(), ' Brouillon conservé '); await fireEvent.press(save());
  expect(screen.getByRole('alert', { name: 'Modification non confirmée' })).toBeVisible();
  expect(field()).toHaveProp('value', ' Brouillon conservé ');
  expect(screen.getByText(/Le résultat peut être indéterminé/)).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Recharger le profil' }));
  expect(field()).toHaveProp('value', ' Brouillon conservé ');
  expect(api.updateMe).toHaveBeenCalledTimes(1); expect(api.getMe).toHaveBeenCalledTimes(2);
  expect(screen.queryByText('Nom public enregistré.')).toBeNull();
  await fireEvent.press(save());
  expect(api.updateMe).toHaveBeenCalledTimes(2);
  expect(screen.getByText('Nom public enregistré.')).toBeVisible();
});

it.each(['unauthorized', 'forbidden'] as const)('shows %s on profile read, keeps logout reachable and permits explicit retry', async (kind) => {
  const api = users(); api.getMe.mockRejectedValueOnce(new ApiError(kind));
  await show(api);
  expect(screen.getByRole('alert', { name: 'Accès au profil refusé' })).toBeVisible();
  expect(screen.queryByLabelText(/^Nom public/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Réessayer le profil' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Modifier le nom public' }));
  expect(field()).toHaveProp('value', USER_A.displayName);
});

it('refuses an invalid mutation response and additive server fields never become editable', async () => {
  const adapter: AxiosAdapter = async (config) => ({ status: 200, statusText: 'Test', config, headers: new AxiosHeaders(),
    data: config.method === 'get' ? { ...USER_A, role: 'ADMIN', createdAt: '2026-11-01T00:00:00.000Z' }
      : { ...USER_A, displayName: 123 },
  });
  const api = createUsersService(createHttpClient({ mode: 'real', baseURL: 'https://api.example.invalid/api/v1', timeoutMs: 1000 }, { adapter }));
  await show(api); await fireEvent.changeText(field(), 'Nom conservé'); await fireEvent.press(save());
  expect(screen.getByRole('alert', { name: 'Modification non confirmée' })).toBeVisible();
  expect(field()).toHaveProp('value', 'Nom conservé');
  expect(screen.queryByText('ADMIN')).toBeNull();
  expect(screen.queryByText('Nom public enregistré.')).toBeNull();
});

it('does not open an editor for a malformed profile or the profile of a different user', async () => {
  const api = users(); api.getMe.mockResolvedValueOnce(USER_B);
  await show(api);
  expect(screen.getByRole('alert', { name: 'Profil indisponible' })).toBeVisible();
  expect(screen.queryByText(USER_B.email)).toBeNull();
  expect(screen.queryByLabelText(/^Nom public/)).toBeNull();
});

it('keeps a draft through a same-account token refresh without rereading or resetting the form', async () => {
  const api = users(); const { f } = await show(api);
  await fireEvent.changeText(field(), 'Brouillon non sensible');
  await act(async () => { await f.service.refresh(); });
  expect(field()).toHaveProp('value', 'Brouillon non sensible');
  expect(api.getMe).toHaveBeenCalledTimes(1);
});

it.each(['read', 'save'] as const)('cannot show account A or its draft after B logs in during an old %s', async (operation) => {
  const api = users(); const f = fixture(); const old = deferred<CurrentUserDto>();
  api.getMe.mockImplementation(async () => f.service.getSnapshot().user!);
  if (operation === 'read') api.getMe.mockReturnValueOnce(old.promise);
  else api.updateMe.mockReturnValueOnce(old.promise);
  await show(api, f);
  if (operation === 'save') { await fireEvent.changeText(field(), 'Brouillon privé A'); await fireEvent.press(save()); }
  const accountB = deferred<MobileSessionDto>(); f.auth.login.mockReturnValueOnce(accountB.promise);
  let signingIn!: Promise<void>;
  await act(async () => { signingIn = f.service.login(LOGIN_B); await until(() => f.auth.login.mock.calls.length === 2); });
  expect(screen.queryByText(USER_A.email)).toBeNull();
  expect(screen.queryByDisplayValue('Brouillon privé A')).toBeNull();
  await act(async () => { accountB.resolve(dto(USER_B)); await signingIn; });
  expect(screen.getByText(USER_B.email)).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Modifier le nom public' }));
  expect(field()).toHaveProp('value', USER_B.displayName);
  await act(async () => { old.resolve({ ...USER_A, displayName: 'Brouillon privé A' }); });
  expect(screen.queryByText(USER_A.email)).toBeNull();
  expect(screen.queryByDisplayValue('Brouillon privé A')).toBeNull();
  expect(field()).toHaveProp('value', USER_B.displayName);
  expect(screen.queryByText('Nom public enregistré.')).toBeNull();
});

it('erases the editor and identity on offline logout and reports unconfirmed revocation', async () => {
  const api = users(); const { f } = await show(api);
  f.auth.logout.mockRejectedValue(new ApiError('network'));
  await fireEvent.changeText(field(), 'Brouillon A');
  await fireEvent.press(screen.getByRole('button', { name: 'Se déconnecter' }));
  expect(screen.queryByText(USER_A.email)).toBeNull();
  expect(screen.queryByDisplayValue('Brouillon A')).toBeNull();
  expect(screen.getByRole('alert', { name: 'Connexion requise' })).toBeVisible();
  expect(screen.getByText(/révocation serveur n.a pas pu être confirmée/)).toBeVisible();
});

it('honors a mutation quota without replaying PATCH when the deadline expires', async () => {
  jest.useFakeTimers();
  try {
    const api = users();
    api.updateMe.mockRejectedValueOnce(new ApiError('rate_limited', { retryAt: Date.now() + 2000 }));
    const { view } = await show(api);
    await fireEvent.changeText(field(), 'Nom fictif après quota'); await fireEvent.press(save());
    expect(save()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Recharger le profil' })).toBeDisabled();
    expect(field()).toHaveProp('value', 'Nom fictif après quota');
    await act(async () => { await jest.advanceTimersByTimeAsync(2000); });
    expect(api.updateMe).toHaveBeenCalledTimes(1);
    await fireEvent.press(save());
    expect(api.updateMe).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Nom public enregistré.')).toBeVisible();
    await view.unmount();
  } finally { jest.useRealTimers(); }
});
