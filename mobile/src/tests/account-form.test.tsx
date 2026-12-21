import { act, fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { AccountForm } from '../features/auth/AccountForm';
import { ApiError } from '../services/errors';
import { SecureStorageError } from '../services/secureStorage';
import { deferred } from './helpers/sessionFixture';

const email = 'fictif@example.invalid';
const password = 'aaaaaaaaaaaa';
async function fill(register = false, secret = password) {
  if (register) await fireEvent.changeText(screen.getByLabelText(/^Nom public/), ' Compte fictif ');
  await fireEvent.changeText(screen.getByLabelText(/^Adresse e-mail/), ' FICTIF@example.invalid ');
  await fireEvent.changeText(screen.getByLabelText(/^Mot de passe/), secret);
  if (register) await fireEvent.changeText(screen.getByLabelText(/^Confirmation du mot de passe/), secret);
}
afterEach(() => jest.useRealTimers());

it('associates invalid registration fields and confirmation with accessible errors without submitting', async () => {
  const submit = jest.fn(async () => undefined);
  await render(<AccountForm mode="register" submit={submit} onSuccess={jest.fn()} />);
  await fireEvent.changeText(screen.getByLabelText('Nom public'), 'Nom\ninterdit');
  await fireEvent.changeText(screen.getByLabelText('Adresse e-mail'), 'invalide');
  await fireEvent.changeText(screen.getByLabelText('Mot de passe'), 'court');
  await fireEvent.changeText(screen.getByLabelText('Confirmation du mot de passe'), 'autre');
  await userEvent.setup().press(screen.getByRole('button', { name: 'Créer mon compte' }));
  expect(submit).not.toHaveBeenCalled();
  expect(screen.getByLabelText(/^Adresse e-mail/)).toHaveProp('accessibilityHint', expect.stringContaining('valide'));
  expect(screen.getByLabelText(/^Mot de passe/)).toHaveProp('accessibilityHint', expect.stringContaining('au moins 12'));
  expect(screen.getByLabelText(/^Confirmation du mot de passe/)).toHaveProp('accessibilityLabelledBy', expect.any(Array));
  expect(screen.getByRole('alert', { name: /Les mots de passe ne correspondent pas/ })).toBeVisible();
  expect(screen.getByRole('alert', { name: /Indiquez un nom/ })).toBeVisible();
});

it('uses exactly the registration policy, strips confirmation and preserves every password character', async () => {
  const submit = jest.fn(async () => undefined);
  const success = jest.fn();
  await render(<AccountForm mode="register" submit={submit} onSuccess={success} />);
  const exact = ' aaaaaaaaaa ';
  await fill(true, exact);
  expect(screen.getByLabelText('Mot de passe')).toHaveProp('secureTextEntry', true);
  expect(screen.getByLabelText('Confirmation du mot de passe')).toHaveProp('secureTextEntry', true);
  expect(screen.getByLabelText('Adresse e-mail')).toHaveProp('keyboardType', 'email-address');
  await fireEvent.press(screen.getByRole('button', { name: 'Créer mon compte' }));
  expect(submit).toHaveBeenCalledWith({ displayName: 'Compte fictif', email, password: exact }, { signal: expect.any(AbortSignal) });
  expect(success).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Mot de passe')).toHaveProp('value', '');
  expect(screen.getByLabelText('Confirmation du mot de passe')).toHaveProp('value', '');
});

it('blocks empty login but accepts an existing one-character password', async () => {
  const submit = jest.fn(async () => undefined);
  await render(<AccountForm mode="login" submit={submit} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Se connecter' }));
  expect(submit).not.toHaveBeenCalled();
  await fill(false, 'x');
  await fireEvent.press(screen.getByRole('button', { name: 'Se connecter' }));
  expect(submit).toHaveBeenCalledWith({ email, password: 'x' });
});

it('shows a refused login without exposing internal details or retaining the password', async () => {
  const submit = jest.fn(async () => { throw new ApiError('unauthorized', { code: 'INVALID_CREDENTIALS' }); });
  const success = jest.fn();
  await render(<AccountForm mode="login" submit={submit} onSuccess={success} />);
  await fill();
  await userEvent.setup().press(screen.getByRole('button', { name: 'Se connecter' }));
  expect(screen.getByText(/Adresse e-mail ou mot de passe incorrect/)).toBeVisible();
  expect(success).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Mot de passe')).toHaveProp('value', '');
});

it.each(['login', 'register'] as const)('prevents repeated %s submissions by button and keyboard while pending', async (mode) => {
  const response = deferred<undefined>();
  const submit = jest.fn(() => response.promise);
  const success = jest.fn();
  await render(mode === 'login' ? <AccountForm mode="login" submit={submit} onSuccess={success} />
    : <AccountForm mode="register" submit={submit} onSuccess={success} />);
  await fill(mode === 'register');
  const button = screen.getByRole('button', { name: mode === 'register' ? 'Créer mon compte' : 'Se connecter' });
  await fireEvent.press(button);
  const pending = screen.getByRole('button', { name: /en cours/ });
  expect(pending).toBeDisabled();
  expect(screen.getByLabelText('Mot de passe')).toHaveProp('editable', false);
  await fireEvent.press(pending);
  await fireEvent(screen.getByLabelText(mode === 'register' ? 'Confirmation du mot de passe' : 'Mot de passe'), 'submitEditing');
  expect(submit).toHaveBeenCalledTimes(1);
  await act(async () => { response.resolve(undefined); });
  expect(success).toHaveBeenCalledTimes(1);
});

it('honors Retry-After across field changes and only submits again after an explicit action', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-11-29T12:00:00.000Z'));
  const submit = jest.fn<Promise<undefined>, [unknown]>()
    .mockRejectedValueOnce(new ApiError('rate_limited', { retryAt: Date.now() + 5000 }))
    .mockResolvedValue(undefined);
  await render(<AccountForm mode="login" submit={submit} />);
  await fill();
  await fireEvent.press(screen.getByRole('button', { name: 'Se connecter' }));
  expect(screen.getByText(/Trop de demandes/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Se connecter' })).toBeDisabled();
  await fill(false, 'x');
  await fireEvent(screen.getByLabelText('Mot de passe'), 'submitEditing');
  expect(submit).toHaveBeenCalledTimes(1);
  await act(async () => jest.advanceTimersByTime(4999));
  expect(screen.getByRole('button', { name: 'Se connecter' })).toBeDisabled();
  await act(async () => jest.advanceTimersByTime(1));
  expect(screen.getByRole('button', { name: 'Se connecter' })).toBeEnabled();
  expect(submit).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole('button', { name: 'Se connecter' }));
  expect(submit).toHaveBeenCalledTimes(2);
});

it('reports a quota without a deadline without inventing a timer or retrying', async () => {
  const submit = jest.fn(async () => { throw new ApiError('rate_limited'); });
  await render(<AccountForm mode="register" submit={submit} onSuccess={jest.fn()} />);
  await fill(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Créer mon compte' }));
  expect(screen.getByText(/Trop de demandes/)).toBeVisible();
  expect(screen.queryByText(/Nouvelle tentative possible/)).toBeNull();
  expect(submit).toHaveBeenCalledTimes(1);
});

it('maps server validation to its field using local text, ignoring unknown paths and messages', async () => {
  const submit = jest.fn(async () => { throw new ApiError('validation', { fields: [
    { location: 'body', path: 'email', code: 'custom', message: 'raw secret must never appear' },
    { location: 'body', path: 'role', code: 'custom', message: 'raw internals' },
  ] }); });
  await render(<AccountForm mode="register" submit={submit} onSuccess={jest.fn()} />);
  await fill(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Créer mon compte' }));
  expect(screen.getByLabelText(/^Adresse e-mail/)).toHaveProp('accessibilityHint', 'Adresse e-mail : valeur refusée par le serveur.');
  expect(screen.queryByText(/raw/)).toBeNull();
});

it.each([
  [new ApiError('conflict'), /Impossible de créer ce compte/],
  [new ApiError('timeout'), /indéterminé/],
  [new ApiError('network'), /inaccessible/],
  [new Error('private native error'), /service est indisponible/],
  [new SecureStorageError(), /stockage sécurisé est indisponible/],
])('does not report success or replay after a service failure', async (error, message) => {
  const submit = jest.fn(async () => { throw error; });
  const success = jest.fn();
  await render(<AccountForm mode="register" submit={submit} onSuccess={success} />);
  await fill(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Créer mon compte' }));
  expect(screen.getByText(message)).toBeVisible();
  expect(screen.queryByText('private native error')).toBeNull();
  expect(success).not.toHaveBeenCalled();
  expect(submit).toHaveBeenCalledTimes(1);
});

it('cancels an unmounted registration and ignores its late success', async () => {
  const response = deferred<undefined>();
  const submit = jest.fn((_body: unknown, _options: { signal?: AbortSignal }) => response.promise);
  const success = jest.fn();
  const view = await render(<AccountForm mode="register" submit={submit} onSuccess={success} />);
  await fill(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Créer mon compte' }));
  const signal = submit.mock.calls[0]![1].signal!;
  await view.unmount();
  expect(signal.aborted).toBe(true);
  await act(async () => response.resolve(undefined));
  expect(success).not.toHaveBeenCalled();
});
