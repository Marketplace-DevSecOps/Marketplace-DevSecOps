import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ConversationsList } from '../features/conversations/ConversationsList';
import type { LoadConversations } from '../features/conversations/conversationsController';
import { SessionProvider } from '../features/auth/SessionProvider';
import { ApiError } from '../services/errors';
import { MOCK_CONVERSATION } from '../services/mock/fixtures';
import type { ConversationWire, Page } from '../schemas/api';
import { deferred, fixture, LOGIN_A, LOGIN_B, USER_A, USER_B } from './helpers/sessionFixture';

const a = { ...MOCK_CONVERSATION, seller: { id: '88888888-8888-4888-8888-888888888888', displayName: 'Correspondant A fictif' } };
const b = { ...a, id: '55555555-5555-4555-8555-555555555556', buyer: { id: USER_B.id, displayName: USER_B.displayName },
  seller: { id: '99999999-9999-4999-8999-999999999999', displayName: 'Correspondant B fictif' } };
const page = (items: ConversationWire[], nextCursor: string | null = null) => ({ items, nextCursor });
const loader = () => jest.fn<ReturnType<LoadConversations>, Parameters<LoadConversations>>();
async function show(load: LoadConversations, f = fixture()) {
  await f.service.login(LOGIN_A);
  const view = await render(<SessionProvider service={f.service}><ConversationsList load={load} source="mock" /></SessionProvider>);
  return { f, view };
}
it('shows loading and then the empty state', async () => {
  const pending = deferred<Page<ConversationWire>>(); const load = loader().mockReturnValueOnce(pending.promise);
  await show(load); expect(screen.getByText('Chargement des conversations…')).toBeVisible();
  await act(async () => { pending.resolve(page([])); });
  expect(screen.getByText('Aucune conversation')).toBeVisible();
});
it('paginates, deduplicates cards and displays an authorized textual preview', async () => {
  const preview = '<b>Dernier message fictif autorisé</b>';
  const first = { ...a, lastMessageSeq: 1, lastMessage: { id: b.id, conversationId: a.id, senderId: USER_A.id,
    clientMessageId: b.id, body: preview, seq: 1, createdAt: a.updatedAt } };
  const next = { ...a, id: b.id };
  const load = loader().mockResolvedValueOnce(page([first], 'opaque_A')).mockResolvedValueOnce(page([first, next]));
  await show(load); expect(screen.getByText(preview)).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Afficher plus de conversations' }));
  expect(load.mock.calls[1]![0]?.cursor).toBe('opaque_A');
  expect(screen.getAllByRole('link', { name: 'Conversation avec ' + a.seller.displayName })).toHaveLength(2);
  expect(screen.getByText('Fin des conversations.')).toBeVisible();
});
it('retains loaded rows on pagination failure and offers an explicit same-page retry', async () => {
  const load = loader().mockResolvedValueOnce(page([a], 'opaque_A')).mockRejectedValueOnce(new ApiError('network'))
    .mockResolvedValueOnce(page([{ ...a, id: b.id }]));
  await show(load); await fireEvent.press(screen.getByRole('button', { name: 'Afficher plus de conversations' }));
  expect(screen.getByRole('alert', { name: 'Suite des conversations indisponible' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Conversation avec ' + a.seller.displayName })).toBeVisible();
  await fireEvent(screen.getByTestId('conversations-list'), 'endReached'); expect(load).toHaveBeenCalledTimes(2);
  await fireEvent.press(screen.getByRole('button', { name: 'Réessayer les conversations' }));
  expect(load.mock.calls[2]![0]?.cursor).toBe('opaque_A');
});
it('allows refreshing and recovers from an initial read error', async () => {
  const load = loader().mockRejectedValueOnce(new ApiError('server')).mockResolvedValueOnce(page([a])).mockResolvedValueOnce(page([]));
  await show(load);
  await fireEvent.press(screen.getByRole('button', { name: 'Réessayer les conversations' }));
  expect(screen.getByRole('link', { name: 'Conversation avec ' + a.seller.displayName })).toBeVisible();
  await fireEvent(screen.getByTestId('conversations-list'), 'refresh');
  expect(screen.getByText('Aucune conversation')).toBeVisible();
  expect(load.mock.calls[2]![0]).toEqual({ limit: 20 });
});
it('keeps an unconnected visitor outside the private list', async () => {
  const f = fixture(); await f.service.restore(); const load = loader();
  await render(<SessionProvider service={f.service}><ConversationsList load={load} source="mock" /></SessionProvider>);
  expect(screen.getByRole('alert', { name: 'Connexion requise' })).toBeVisible(); expect(load).not.toHaveBeenCalled();
});
it('removes A’s conversations and ignores A’s late page after a change to B', async () => {
  const old = deferred<Page<ConversationWire>>();
  const load = loader().mockResolvedValueOnce(page([a], 'opaque_A')).mockReturnValueOnce(old.promise).mockResolvedValueOnce(page([b]));
  const { f } = await show(load);
  await fireEvent.press(screen.getByRole('button', { name: 'Afficher plus de conversations' }));
  const signal = load.mock.calls[1]![1]!.signal!;
  await act(async () => { await f.service.login(LOGIN_B); });
  expect(signal.aborted).toBe(true);
  expect(screen.queryByRole('link', { name: 'Conversation avec ' + a.seller.displayName })).toBeNull();
  expect(screen.getByRole('link', { name: 'Conversation avec ' + b.seller.displayName })).toBeVisible();
  await act(async () => { old.resolve(page([a])); });
  expect(screen.queryByRole('link', { name: 'Conversation avec ' + a.seller.displayName })).toBeNull();
});
it('clears all private cards on logout', async () => {
  await show(loader().mockResolvedValue(page([a])));
  await fireEvent.press(screen.getByRole('button', { name: 'Options du compte' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Se déconnecter' }));
  expect(screen.queryByRole('link', { name: 'Conversation avec ' + a.seller.displayName })).toBeNull();
  expect(screen.getByRole('alert', { name: 'Connexion requise' })).toBeVisible();
});
