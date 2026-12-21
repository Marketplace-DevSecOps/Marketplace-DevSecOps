// Entire UI journey with explicit REST/socket/storage doubles; no device or real server.
import { act, fireEvent } from '@testing-library/react-native';
import { renderRouter, screen, testRouter } from 'expo-router/testing-library';
import * as services from '../services';
import * as configuration from '../services/config';
import { createSessionController } from '../services/sessionController';
import { createSessionTransport } from '../services/sessionTransport';
import { createRealtimeManager } from '../services/realtime/realtimeManager';
import { getConversationController } from '../features/messages/conversationRuntime';
import type { MessageDto } from '../schemas/api';
import { MOCK_PASSWORD, MOCK_PRODUCTS, MOCK_USER } from '../services/mock/fixtures';
import { navigationRoutes } from './helpers/navigationRoutes';
import { FakeSocket } from './helpers/fakeSocket';
import { CLOCK, until } from './helpers/sessionFixture';

jest.mock('expo-crypto', () => ({ randomUUID: () => '90000000-0000-4000-8000-000000000901' }));

it('DEMO-01 simulation: login → catalogue → product → conversation → exchange → disconnect/catch-up → logout', async () => {
  jest.useFakeTimers(); jest.setSystemTime(CLOCK);
  let token: string | null = null; let stored: string | null = null;
  const api = services.createServices(configuration.readApiConfig({ mode: 'mock' }, true), { accessToken: () => token });
  const auth = { ...api.auth,
    login: async (body: Parameters<typeof api.auth.login>[0]) => { const result = await api.auth.login(body); token = result.accessToken; return result; },
    refresh: async (body: Parameters<typeof api.auth.refresh>[0]) => { const result = await api.auth.refresh(body); token = result.accessToken; return result; },
    logout: async (body: Parameters<typeof api.auth.logout>[0]) => { await api.auth.logout(body); token = null; return undefined; },
  };
  const store = { read: async () => stored, write: async (value: string) => { stored = value; }, clear: async () => { stored = null; } };
  const session = createSessionController({ auth: createSessionTransport({ auth, source: 'mock', readUser: () => api.users.getMe() }), store, source: 'mock' });
  const sockets: FakeSocket[] = []; const canonical: MessageDto[] = [];
  // mode real exercises the actual mobile reconnect/join logic using FakeSocket only.
  const manager = createRealtimeManager({ session, random: () => 1,
    configuration: () => ({ mode: 'real', baseURL: 'https://demo.example.invalid/api/v1', timeoutMs: 1000 }),
    createSocket: () => { const socket = new FakeSocket(); sockets.push(socket); return socket; } });
  jest.spyOn(services, 'getApiServices').mockReturnValue(api);
  jest.spyOn(configuration, 'configuredServiceMode').mockReturnValue('mock');
  jest.spyOn(api.messages, 'list').mockImplementation(async (id, query) => ({ items: canonical.filter(m => m.conversationId === id && m.seq > (query?.afterSeq ?? 0)), nextCursor: null }));
  await renderRouter(navigationRoutes(session, manager), { initialUrl: '/login?returnTo=%2F' });
  await fireEvent.changeText(screen.getByLabelText('Adresse e-mail'), MOCK_USER.email);
  await fireEvent.changeText(screen.getByLabelText('Mot de passe'), MOCK_PASSWORD);
  await fireEvent.press(screen.getByRole('button', { name: 'Se connecter' }));
  expect(screen).toHavePathname('/'); expect(session.getSnapshot().user?.id).toBe(MOCK_USER.id); expect(stored).not.toBeNull();
  await until(() => sockets.length === 1); const first = sockets[0]!;
  await act(async () => { first.fire('connect'); });
  const product = MOCK_PRODUCTS[0]!;
  await fireEvent.press(screen.getByRole('link', { name: new RegExp(product.title) }));
  expect(screen).toHavePathname('/products/' + product.id);
  await fireEvent.press(screen.getByRole('button', { name: 'Contacter le vendeur' }));
  const join = first.emissions.find(e => e.event === 'conversation:join')!; const id = join.payload.conversationId;
  await act(async () => { join.ack({ ok: true, data: { conversationId: id, lastMessageSeq: 0 } }); });
  expect(screen).toHavePathname('/conversations/' + id);
  await screen.findByText('Aucun message pour le moment.');
  await fireEvent.changeText(screen.getByLabelText('Message'), 'Bonjour démonstration fictive');
  await fireEvent.press(screen.getByRole('button', { name: 'Envoyer le message' }));
  const send = first.emissions.find(e => e.event === 'message:send')!;
  const one: MessageDto = { id: '90000000-0000-4000-8000-000000000001', conversationId: id, senderId: MOCK_USER.id,
    clientMessageId: send.payload.clientMessageId!, body: send.payload.body!, seq: 1, createdAt: new Date(CLOCK).toISOString() };
  canonical.push(one);
  await act(async () => { first.fire('message:created', one); send.ack({ ok: true, data: one }); });
  const two = { ...one, id: '90000000-0000-4000-8000-000000000002', clientMessageId: '90000000-0000-4000-8000-000000000902',
    senderId: product.seller.id, seq: 2, body: 'Réponse fictive du vendeur' };
  canonical.push(two); await act(async () => { first.fire('message:created', two); });
  expect(screen.getByText(two.body)).toBeVisible();
  await act(async () => { first.fire('disconnect', 'transport close'); });
  const three = { ...two, id: '90000000-0000-4000-8000-000000000003', clientMessageId: '90000000-0000-4000-8000-000000000903', seq: 3, body: 'Message fictif manqué pendant la coupure' };
  canonical.push(three);
  await act(async () => { await jest.advanceTimersByTimeAsync(1000); });
  expect(sockets).toHaveLength(2); const second = sockets[1]!;
  await act(async () => { second.fire('connect'); });
  expect(screen.queryByText(three.body)).toBeNull();
  const rejoin = second.emissions.find(e => e.event === 'conversation:join')!;
  await act(async () => { rejoin.ack({ ok: true, data: { conversationId: id, lastMessageSeq: 3 } }); });
  expect(await screen.findByText(three.body)).toBeVisible();
  expect(getConversationController(session, manager, id).getSnapshot().messages).toEqual(canonical);
  expect(screen.getAllByText(one.body)).toHaveLength(1);
  await fireEvent.press(screen.getByRole('button', { name: 'Options du compte' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Se déconnecter' }));
  expect(session.getSnapshot().user).toBeNull(); expect(stored).toBeNull(); expect(second.close).toHaveBeenCalled();
  expect(second.listenerCount()).toBe(0); expect(screen.queryByText(three.body)).toBeNull();
  if (testRouter.canGoBack()) await testRouter.back();
  expect(screen.queryByText(one.body)).toBeNull();
  jest.useRealTimers();
});
