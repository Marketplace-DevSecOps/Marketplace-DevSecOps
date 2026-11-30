import { AppState, type AppStateStatus } from 'react-native';
import { act, fireEvent } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';
import { createRealtimeManager } from '../services/realtime/realtimeManager';
import { FakeSocket } from './helpers/fakeSocket';
import { navigationRoutes } from './helpers/navigationRoutes';
import { CLOCK, deferred, fixture, LOGIN_A, LOGIN_B } from './helpers/sessionFixture';
import * as services from '../services';
import * as configuration from '../services/config';
import { ApiError } from '../services/errors';
import { MOCK_CONVERSATION, MOCK_PASSWORD, MOCK_USER } from '../services/mock/fixtures';
import type { MessageDto } from '../schemas/api';

jest.mock('expo-crypto', () => { let key = 7000; return {
  randomUUID: () => '80000000-0000-4000-8000-' + (++key).toString(16).padStart(12, '0'),
}; });
const ID = MOCK_CONVERSATION.id;
async function setup() {
  const f = fixture(); await f.service.login(LOGIN_A);
  let token: string | null = null;
  const api = services.createServices(configuration.readApiConfig({ mode: 'mock' }, true), { accessToken: () => token });
  token = (await api.auth.login({ email: MOCK_USER.email, password: MOCK_PASSWORD })).accessToken;
  jest.spyOn(services, 'getApiServices').mockReturnValue(api);
  jest.spyOn(configuration, 'configuredServiceMode').mockReturnValue('mock');
  const manager = createRealtimeManager({ session: f.service, now: () => CLOCK,
    configuration: () => ({ mode: 'mock', baseURL: 'https://mock.example.invalid/api/v1', timeoutMs: 1000 }),
    createSocket: () => new FakeSocket() });
  const send = jest.spyOn(api.messages, 'send'); const load = jest.spyOn(api.messages, 'list');
  await renderRouter(navigationRoutes(f.service, manager), { initialUrl: '/conversations/' + ID });
  return { f, api, manager, send, load };
}
it('loads an empty simulated history and identifies both mock mode and the lack of a realtime server', async () => {
  await setup(); expect(await screen.findByText('Aucun message pour le moment.')).toBeVisible();
  expect(screen.getByText(/MODE MOCK.*DONNÉES FICTIVES/)).toBeVisible();
  expect(screen.getByText('Le transport temps réel n’est pas simulé dans ce mode.')).toBeVisible();
  expect(screen.getByText('Historique en attente de synchronisation.')).toBeVisible();
  expect(screen.getByLabelText('Message')).toBeVisible();
});
it('associates invalid message errors with the accessible composer without sending', async () => {
  const { send } = await setup(); await screen.findByText('Aucun message pour le moment.');
  await fireEvent.changeText(screen.getByLabelText('Message'), '   ');
  await fireEvent.press(screen.getByRole('button', { name: 'Envoyer le message' }));
  expect(send).not.toHaveBeenCalled();
  const input = screen.getByDisplayValue('   ');
  expect(input.props.accessibilityLabel).toContain('Erreur'); expect(input.props.accessibilityLabelledBy).toHaveLength(2);
});
it('blocks repeated presses, keeps a new draft, and confirms only the canonical REST response', async () => {
  const { send } = await setup(); await screen.findByText('Aucun message pour le moment.');
  const pending = deferred<MessageDto>(); send.mockReturnValueOnce(pending.promise);
  await fireEvent.changeText(screen.getByLabelText('Message'), '<b>Texte brut</b>');
  const button = screen.getByRole('button', { name: 'Envoyer le message' });
  await fireEvent.press(button); await fireEvent.press(button);
  expect(send).toHaveBeenCalledTimes(1); expect(button).toBeDisabled();
  expect(screen.getByText('En attente de confirmation')).toBeVisible();
  expect(screen.queryByText(/Confirmé par le serveur/)).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Message'), 'Brouillon suivant');
  const payload = send.mock.calls[0]![1];
  await act(async () => { pending.resolve({ id: '99999999-9999-4999-8999-999999999999', conversationId: ID,
    senderId: MOCK_USER.id, clientMessageId: payload.clientMessageId, body: payload.body, seq: 1, createdAt: new Date(CLOCK).toISOString() }); });
  expect(screen.getByText('Confirmé par le serveur · n° 1')).toBeVisible();
  expect(screen.getByText('<b>Texte brut</b>')).toBeVisible(); expect(screen.getByDisplayValue('Brouillon suivant')).toBeVisible();
});
it('reuses the same logical id after a network error and shows the failure before retry', async () => {
  const { send } = await setup(); await screen.findByText('Aucun message pour le moment.');
  send.mockRejectedValueOnce(new ApiError('network'));
  await fireEvent.changeText(screen.getByLabelText('Message'), 'Réessayer sans doublon');
  await fireEvent.press(screen.getByRole('button', { name: 'Envoyer le message' }));
  expect(screen.getByText('Échec de l’envoi')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Réessayer cet envoi' }));
  expect(send.mock.calls[1]![1]).toEqual(send.mock.calls[0]![1]);
  expect(screen.getByText('Confirmé par le serveur · n° 1')).toBeVisible();
});
it('handles a quota without retrying automatically and keeps the current draft editable', async () => {
  const { send } = await setup(); await screen.findByText('Aucun message pour le moment.');
  send.mockRejectedValueOnce(new ApiError('rate_limited', { retryAt: Date.now() + 60000 }));
  await fireEvent.changeText(screen.getByLabelText('Message'), 'Quota'); await fireEvent.press(screen.getByRole('button', { name: 'Envoyer le message' }));
  expect(screen.getByRole('button', { name: 'Réessayer cet envoi' })).toBeDisabled();
  expect(send).toHaveBeenCalledTimes(1);
  await fireEvent.changeText(screen.getByLabelText('Message'), 'Brouillon pendant le quota');
  expect(screen.getByDisplayValue('Brouillon pendant le quota')).toBeVisible();
});
it('clears A messages and draft before B becomes visible, including a late successful response', async () => {
  const { f, send } = await setup(); await screen.findByText('Aucun message pour le moment.');
  const pending = deferred<MessageDto>(); send.mockReturnValueOnce(pending.promise);
  await fireEvent.changeText(screen.getByLabelText('Message'), 'Donnée privée A'); await fireEvent.press(screen.getByRole('button', { name: 'Envoyer le message' }));
  await fireEvent.changeText(screen.getByLabelText('Message'), 'Brouillon privé A');
  const payload = send.mock.calls[0]![1];
  await act(async () => { await f.service.login(LOGIN_B); });
  expect(screen.queryByText('Donnée privée A')).toBeNull(); expect(screen.queryByDisplayValue('Brouillon privé A')).toBeNull();
  await act(async () => { pending.resolve({ id: '99999999-9999-4999-8999-999999999999', conversationId: ID,
    senderId: MOCK_USER.id, clientMessageId: payload.clientMessageId, body: payload.body, seq: 1, createdAt: new Date(CLOCK).toISOString() }); });
  expect(screen.queryByText('Donnée privée A')).toBeNull();
});
it('provides an explicit recovery action after an invalid history response', async () => {
  const { load } = await setup(); await screen.findByText('Aucun message pour le moment.');
  load.mockResolvedValueOnce({ items: [{ invalid: true }], nextCursor: null } as never);
  await fireEvent.press(screen.getByRole('button', { name: 'Actualiser les messages' }));
  expect(screen.getByText('La réponse du serveur ne respecte pas le contrat attendu.')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Réessayer la récupération' }));
  expect(await screen.findByText('Aucun message pour le moment.')).toBeVisible();
});

it('pauses a slow mock history in background and reads it again on foreground without claiming a real socket', async () => {
  const h = await setup(); await screen.findByText('Aucun message pour le moment.');
  const old = deferred<Awaited<ReturnType<typeof h.api.messages.list>>>(); h.load.mockReturnValueOnce(old.promise);
  await fireEvent.press(screen.getByRole('button', { name: 'Actualiser les messages' }));
  const signal = h.load.mock.calls[1]![2]!.signal!;
  await act(async () => { h.manager.setForeground(false); }); expect(signal.aborted).toBe(true);
  await act(async () => { h.manager.setForeground(true); }); expect(h.load).toHaveBeenCalledTimes(3);
  await act(async () => { old.resolve({ items: [], nextCursor: null }); });
  expect(screen.getByText('Aucun message pour le moment.')).toBeVisible();
  expect(screen.getByText('Le transport temps réel n’est pas simulé dans ce mode.')).toBeVisible();
});

it.each(['network', 'timeout', 'rate_limited'] as const)('offers an explicit history recovery after %s while keeping the draft', async kind => {
  const listeners = new Set<(state: AppStateStatus) => void>();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => { listeners.add(listener); return { remove: () => { listeners.delete(listener); } }; });
  const h = await setup(); await screen.findByText('Aucun message pour le moment.');
  const now = Date.now(); // renderRouter installs its own fake clock.
  await fireEvent.changeText(screen.getByLabelText('Message'), 'Brouillon conservé');
  h.load.mockRejectedValueOnce(new ApiError(kind, kind === 'rate_limited' ? { retryAt: now + 5000 } : {}));
  await fireEvent.press(screen.getByRole('button', { name: 'Actualiser les messages' }));
  const retry = () => screen.getByRole('button', { name: 'Réessayer la récupération' });
  expect(screen.getByDisplayValue('Brouillon conservé')).toBeVisible();
  if (kind === 'rate_limited') {
    expect(retry()).toBeDisabled(); const before = h.load.mock.calls.length; jest.setSystemTime(now + 5001);
    await act(async () => { listeners.forEach(fn => fn('active')); }); expect(h.load).toHaveBeenCalledTimes(before);
  }
  expect(retry()).toBeEnabled(); await fireEvent.press(retry()); expect(screen.queryByRole('button', { name: 'Réessayer la récupération' })).toBeNull();
  expect(screen.getByDisplayValue('Brouillon conservé')).toBeVisible();
});
