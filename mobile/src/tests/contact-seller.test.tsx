import { act, fireEvent } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';
import { router } from 'expo-router';
import { navigationRoutes } from './helpers/navigationRoutes';
import { deferred, fixture, LOGIN_A, LOGIN_B, USER_B } from './helpers/sessionFixture';
import * as services from '../services';
import * as configuration from '../services/config';
import { ApiError } from '../services/errors';
import { MOCK_CONVERSATION, MOCK_PRODUCTS, MOCK_PASSWORD, MOCK_USER } from '../services/mock/fixtures';
import type { ConversationWire } from '../schemas/api';

const product = MOCK_PRODUCTS[0]!;
async function setup(authenticated = true) {
  const f = fixture(); if (authenticated) await f.service.login(LOGIN_A);
  let bearer: string | null = null;
  const api = services.createServices(configuration.readApiConfig({ mode: 'mock' }, true), { accessToken: () => bearer });
  bearer = (await api.auth.login({ email: MOCK_USER.email, password: MOCK_PASSWORD })).accessToken;
  jest.spyOn(services, 'getApiServices').mockReturnValue(api);
  jest.spyOn(configuration, 'configuredServiceMode').mockReturnValue('mock');
  const create = jest.spyOn(api.conversations, 'create');
  await renderRouter(navigationRoutes(f.service), { initialUrl: '/products/' + product.id });
  return { f, api, create };
}
it('takes a visitor to login and preserves the product destination without a POST', async () => {
  const { create } = await setup(false);
  await fireEvent.press(screen.getByRole('link', { name: 'Contacter le vendeur' }));
  expect(screen).toHavePathname('/login'); expect(create).not.toHaveBeenCalled();
});
it('creates or retrieves a conversation and navigates once, despite repeated presses', async () => {
  const { create } = await setup(); const pending = deferred<ConversationWire>();
  create.mockReturnValueOnce(pending.promise);
  const button = screen.getByRole('button', { name: 'Contacter le vendeur' });
  await fireEvent.press(button); await fireEvent.press(button);
  expect(create).toHaveBeenCalledTimes(1);
  expect(create.mock.calls[0]![0]).toEqual({ productId: product.id });
  expect(button).toBeDisabled();
  await act(async () => { pending.resolve(MOCK_CONVERSATION); });
  expect(screen).toHavePathname('/conversations/' + MOCK_CONVERSATION.id);
  expect(screen.getByText(/Aucun message n.est chargé ou envoyé/)).toBeVisible();
});
it.each(['not_found', 'forbidden', 'validation', 'network', 'invalid_response'] as const)(
  'handles a %s error without navigation or automatic repetition', async (kind) => {
    const { create } = await setup(); create.mockRejectedValueOnce(new ApiError(kind));
    await fireEvent.press(screen.getByRole('button', { name: 'Contacter le vendeur' }));
    expect(screen).toHavePathname('/products/' + product.id);
    expect(screen.getByRole('alert', { name: kind === 'not_found' ? 'Produit indisponible pour le contact' : 'Ouverture de conversation impossible' })).toBeVisible();
    expect(create).toHaveBeenCalledTimes(1);
  },
);
it('blocks contact of the current seller’s own product locally', async () => {
  const { f, create } = await setup();
  await act(async () => { await f.service.login(LOGIN_B); });
  expect(f.service.getSnapshot().user?.id).toBe(USER_B.id);
  const button = screen.getByRole('button', { name: 'Contacter le vendeur' });
  expect(button).toBeDisabled(); await fireEvent.press(button); expect(create).not.toHaveBeenCalled();
});
it('does not navigate for an old account’s creation response after B signs in', async () => {
  const { f, create } = await setup(); const pending = deferred<ConversationWire>(); create.mockReturnValueOnce(pending.promise);
  await fireEvent.press(screen.getByRole('button', { name: 'Contacter le vendeur' }));
  const signal = create.mock.calls[0]![1]!.signal!;
  await act(async () => { await f.service.login(LOGIN_B); });
  expect(signal.aborted).toBe(true);
  await act(async () => { pending.resolve(MOCK_CONVERSATION); });
  expect(screen).toHavePathname('/products/' + product.id);
});
it('refuses a response tied to another product instead of navigating to it', async () => {
  const { create } = await setup(); create.mockResolvedValueOnce({ ...MOCK_CONVERSATION, productId: MOCK_PRODUCTS[1]!.id });
  await fireEvent.press(screen.getByRole('button', { name: 'Contacter le vendeur' }));
  expect(screen).toHavePathname('/products/' + product.id);
  expect(screen.getByRole('alert', { name: 'Ouverture de conversation impossible' })).toBeVisible();
});
it('runs creation/retrieval through the existing deterministic services and follows the returned id', async () => {
  const { api, create } = await setup();
  await fireEvent.press(screen.getByRole('button', { name: 'Contacter le vendeur' }));
  expect(screen).toHavePathname('/conversations/' + MOCK_CONVERSATION.id);
  expect(create).toHaveBeenCalledTimes(1);
  await expect(api.conversations.list()).resolves.toMatchObject({ items: [{ id: MOCK_CONVERSATION.id }] });
  const fresh = await api.conversations.create({ productId: MOCK_PRODUCTS[1]!.id });
  expect(fresh.id).not.toBe(MOCK_CONVERSATION.id);
  await expect(api.conversations.create({ productId: MOCK_PRODUCTS[1]!.id })).resolves.toMatchObject({ id: fresh.id });
  expect((await api.conversations.list()).items).toHaveLength(2);
});
it('allows an explicit contact again after returning from the conversation to the product', async () => {
  const { create } = await setup();
  await fireEvent.press(screen.getByRole('button', { name: 'Contacter le vendeur' }));
  await act(async () => { router.back(); });
  expect(screen).toHavePathname('/products/' + product.id);
  const button = screen.getByRole('button', { name: 'Contacter le vendeur' });
  expect(button).not.toBeDisabled();
  await fireEvent.press(button);
  expect(create).toHaveBeenCalledTimes(2);
  expect(screen).toHavePathname('/conversations/' + MOCK_CONVERSATION.id);
});
it('blocks repeated contact while the server retry deadline is active', async () => {
  const { create } = await setup();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(1000);
  create.mockRejectedValueOnce(new ApiError('rate_limited', { retryAt: 6000 }));
  await fireEvent.press(screen.getByRole('button', { name: 'Contacter le vendeur' }));
  expect(screen.getByRole('button', { name: 'Contacter le vendeur' })).toBeDisabled();
  await fireEvent.press(screen.getByRole('button', { name: 'Contacter le vendeur' }));
  expect(create).toHaveBeenCalledTimes(1);
  clock.mockRestore();
});
