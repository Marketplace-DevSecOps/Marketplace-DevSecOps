import { act, fireEvent } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';
import { router } from 'expo-router';
import { AppState, type AppStateStatus } from 'react-native';
import { createRealtimeManager } from '../services/realtime/realtimeManager';
import { navigationRoutes } from './helpers/navigationRoutes';
import { CLOCK, fixture, LOGIN_A, LOGIN_B, until } from './helpers/sessionFixture';
import { FakeSocket } from './helpers/fakeSocket';

const A = '55555555-5555-4555-8555-555555555555';
const B = '55555555-5555-4555-8555-555555555556';
async function setup() {
  const f = fixture(); await f.service.login(LOGIN_A);
  const sockets: FakeSocket[] = [];
  const manager = createRealtimeManager({ session: f.service, now: () => CLOCK,
    configuration: () => ({ mode: 'real', baseURL: 'https://api.example.invalid/api/v1', timeoutMs: 1000 }),
    createSocket: () => { const socket = new FakeSocket(); sockets.push(socket); return socket; } });
  const routes = navigationRoutes(f.service, manager);
  const view = await renderRouter(routes, { initialUrl: '/conversations/' + A });
  await act(async () => { await until(() => sockets.length === 1); });
  return { f, sockets, manager, routes, view };
}
it('joins the focused conversation, shows connection state and never claims synchronized history', async () => {
  const { sockets, manager } = await setup();
  expect(screen.getByText('Connexion temps réel en cours')).toBeVisible();
  await act(async () => { sockets[0]!.fire('connect'); });
  expect(sockets[0]!.emissions[0]!.payload).toEqual({ conversationId: A });
  await act(async () => { sockets[0]!.accept(0); });
  expect(screen.getByText('Temps réel connecté')).toBeVisible();
  expect(screen.getByText('Conversation rejointe pour cette connexion.')).toBeVisible();
  expect(screen.getByText(/Une connexion rétablie/)).toBeVisible();
  expect(manager.getSnapshot().historySynchronized).toBe(false);
});
it('handles forward/back navigation without creating a second active socket or duplicate join listener', async () => {
  const { sockets } = await setup(); const socket = sockets[0]!;
  await act(async () => { socket.fire('connect'); socket.accept(0); });
  await act(async () => { router.push({ pathname: '/conversations/[id]', params: { id: B } }); });
  expect(socket.emissions[1]).toMatchObject({ event: 'conversation:leave', payload: { conversationId: A } });
  await act(async () => { socket.accept(1); });
  expect(socket.emissions[2]).toMatchObject({ event: 'conversation:join', payload: { conversationId: B } });
  await act(async () => { socket.accept(2); router.back(); });
  expect(screen).toHavePathname('/conversations/' + A);
  await act(async () => { socket.accept(3); });
  expect(socket.emissions[4]).toMatchObject({ event: 'conversation:join', payload: { conversationId: A } });
  await act(async () => { socket.accept(4); });
  expect(sockets).toHaveLength(1); expect(socket.listenerCount()).toBe(4);
});
it('closes A on account change and clears all transport state on logout from a private screen', async () => {
  const { f, manager, sockets } = await setup(); const old = sockets[0]!;
  await act(async () => { old.fire('connect'); old.accept(0); });
  await act(async () => { await f.service.login(LOGIN_B); });
  expect(old.close).toHaveBeenCalledTimes(1); expect(old.listenerCount()).toBe(0);
  expect(manager.getSnapshot().joinedConversationId).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Options du compte' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Se déconnecter' }));
  expect(manager.getSnapshot()).toMatchObject({ desiredConversationId: null, joinedConversationId: null, status: 'offline' });
  expect(screen.queryByText('Temps réel connecté')).toBeNull();
  for (const socket of sockets) expect(socket.listenerCount()).toBe(0);
});
it('removes app-state observers on unmount and pauses the shared transport in background', async () => {
  const handlers = new Set<(state: AppStateStatus) => void>();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, handler) => {
    handlers.add(handler); return { remove: () => { handlers.delete(handler); } };
  });
  const { view, sockets } = await setup();
  await act(async () => { handlers.forEach((fn) => fn('background')); });
  expect(sockets[0]!.close).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Connexion interrompue.')).toBeVisible();
  await act(async () => { handlers.forEach((fn) => fn('active')); });
  expect(sockets).toHaveLength(2);
  await view.unmount(); expect(handlers.size).toBe(0);
  expect(sockets[1]!.close).toHaveBeenCalledTimes(1); expect(sockets[1]!.listenerCount()).toBe(0);
});
