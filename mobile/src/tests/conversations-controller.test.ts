import { AxiosHeaders, type AxiosAdapter } from 'axios';
import { createConversationsController, type LoadConversations } from '../features/conversations/conversationsController';
import { conversationView } from '../features/conversations/conversationView';
import { createConversationsService } from '../services/conversations';
import { createHttpClient } from '../services/http';
import { ApiError } from '../services/errors';
import { MOCK_CONVERSATION } from '../services/mock/fixtures';
import type { ConversationWire, Page } from '../schemas/api';
import { deferred, until, USER_A } from './helpers/sessionFixture';

const a = MOCK_CONVERSATION;
const b = { ...a, id: '55555555-5555-4555-8555-555555555556' };
const page = (items: ConversationWire[], nextCursor: string | null = null) => ({ items, nextCursor });
const loader = () => jest.fn<ReturnType<LoadConversations>, Parameters<LoadConversations>>();
const published = { id: a.id, productId: a.productId, role: 'BUYER' as const, counterpart: a.seller,
  lastMessageSeq: 2, createdAt: a.createdAt, updatedAt: a.updatedAt };

it('paginates with opaque cursors, removes duplicates and refreshes from the first page', async () => {
  const load = loader().mockResolvedValueOnce(page([a], 'opaque_A')).mockResolvedValueOnce(page([a, b]))
    .mockResolvedValueOnce(page([]));
  const model = createConversationsController(load, USER_A.id, 'mock');
  await model.start(); await model.more();
  expect(load.mock.calls[1]![0]).toEqual({ limit: 20, cursor: 'opaque_A' });
  expect(model.getSnapshot().items.map((item) => item.id)).toEqual([a.id, b.id]);
  await model.refresh();
  expect(load.mock.calls[2]![0]).toEqual({ limit: 20 });
  expect(model.getSnapshot()).toMatchObject({ items: [], initialized: true, nextCursor: null });
});
it('coalesces simultaneous page requests and retries pagination only explicitly after failure', async () => {
  const pending = deferred<Page<ConversationWire>>();
  const load = loader().mockResolvedValueOnce(page([a], 'opaque_A')).mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(page([b]));
  const model = createConversationsController(load, USER_A.id, 'mock'); await model.start();
  const first = model.more(); expect(model.more()).toBe(first);
  await until(() => load.mock.calls.length === 2); pending.reject(new ApiError('server')); await first;
  expect(model.getSnapshot().items).toHaveLength(1);
  await model.more(true); expect(load).toHaveBeenCalledTimes(2);
  await model.retry(); expect(load.mock.calls[2]![0]?.cursor).toBe('opaque_A');
  expect(model.getSnapshot().items).toHaveLength(2);
});
it('clears private data and ignores a response from an old account after cleanup', async () => {
  const old = deferred<Page<ConversationWire>>();
  const load = loader().mockResolvedValueOnce(page([a], 'opaque_A')).mockReturnValueOnce(old.promise);
  const model = createConversationsController(load, USER_A.id, 'mock'); await model.start();
  const pending = model.more(); await until(() => load.mock.calls.length === 2); model.stop();
  expect(load.mock.calls[1]![1]!.signal!.aborted).toBe(true);
  old.resolve(page([b])); await pending;
  expect(model.getSnapshot()).toMatchObject({ items: [], nextCursor: null, initialized: false });
});
it('rejects a mock conversation belonging to another account and never renders its preview', async () => {
  const load = loader().mockResolvedValue(page([{ ...a, buyer: { ...a.buyer, id: b.productId } }]));
  const model = createConversationsController(load, USER_A.id, 'mock'); await model.start();
  expect(model.getSnapshot()).toMatchObject({ items: [], error: { value: { kind: 'invalid_response' } } });
});
it('does not invent a last message for the published OpenAPI DTO', () => {
  expect(conversationView(published, USER_A.id, 'real').preview).toBe('Aperçu non fourni par le serveur.');
  expect(() => conversationView(a, USER_A.id, 'real')).toThrow();
});
it('validates a last message sender before showing its authorized mock preview', () => {
  const lastMessage = { id: b.id, conversationId: a.id, senderId: a.buyer.id, body: '<b>Texte privé fictif</b>',
    clientMessageId: b.id, seq: 1, createdAt: a.updatedAt };
  const wire = { ...a, lastMessageSeq: 1, lastMessage };
  expect(conversationView(wire, USER_A.id, 'mock').preview).toBe(lastMessage.body);
  expect(() => conversationView({ ...wire, lastMessage: { ...lastMessage, senderId: a.productId } }, USER_A.id, 'mock')).toThrow();
});
it('consumes the real-style conversation wire contract and sends only productId on creation', async () => {
  const adapter: AxiosAdapter = jest.fn(async (config) => {
    if (config.method === 'post') expect(JSON.parse(config.data as string)).toEqual({ productId: a.productId });
    return { status: config.method === 'post' ? 201 : 200, statusText: 'Test', config, headers: new AxiosHeaders(),
      data: config.method === 'post' ? published : page([published]) };
  });
  const api = createConversationsService(createHttpClient({ mode: 'real', baseURL: 'https://api.example.invalid/api/v1', timeoutMs: 1000 },
    { adapter, accessToken: () => 'fixture-access' }));
  await expect(api.create({ productId: a.productId })).resolves.toEqual(published);
  await expect(api.list()).resolves.toEqual(page([published]));
  await expect(api.create({ productId: a.productId, sellerId: a.seller.id } as never)).rejects.toMatchObject({ kind: 'validation' });
  expect(adapter).toHaveBeenCalledTimes(2);
});
it('rejects an unannounced real preview rather than displaying private extra data', async () => {
  const adapter: AxiosAdapter = async (config) => ({ status: 200, statusText: 'Test', config, headers: {}, data: { ...published, lastMessage: { body: 'injected' } } });
  const api = createConversationsService(createHttpClient({ mode: 'real', baseURL: 'https://api.example.invalid/api/v1', timeoutMs: 1000 }, { adapter }));
  await expect(api.create({ productId: a.productId })).rejects.toMatchObject({ kind: 'invalid_response' });
});
it('honors a server retry deadline without an automatic retry', async () => {
  let clock = 0; const load = loader().mockRejectedValueOnce(new ApiError('rate_limited', { retryAt: 5000 })).mockResolvedValueOnce(page([]));
  const model = createConversationsController(load, USER_A.id, 'mock', () => clock);
  await model.start(); await model.retry(); expect(load).toHaveBeenCalledTimes(1);
  clock = 5000; await model.retry(); expect(load).toHaveBeenCalledTimes(2);
});
it('rejects a malformed page without exposing its otherwise valid private rows', async () => {
  const load = loader().mockResolvedValue({ items: [a, { id: 'bad' }], nextCursor: null } as never);
  const model = createConversationsController(load, USER_A.id, 'mock'); await model.start();
  expect(model.getSnapshot()).toMatchObject({ items: [], error: { value: { kind: 'invalid_response' } } });
});
it('ignores an obsolete next page when refreshing the account list', async () => {
  const old = deferred<Page<ConversationWire>>();
  const load = loader().mockResolvedValueOnce(page([a], 'opaque_A')).mockReturnValueOnce(old.promise).mockResolvedValueOnce(page([]));
  const model = createConversationsController(load, USER_A.id, 'mock'); await model.start();
  const pending = model.more(); await until(() => load.mock.calls.length === 2);
  await model.refresh(); expect(load.mock.calls[1]![1]!.signal!.aborted).toBe(true);
  old.resolve(page([b])); await pending;
  expect(model.getSnapshot()).toMatchObject({ items: [], initialized: true, nextCursor: null });
});
