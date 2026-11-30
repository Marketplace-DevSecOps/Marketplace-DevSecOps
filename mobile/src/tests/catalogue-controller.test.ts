import { createCatalogueController, type LoadProducts } from '../features/catalogue/catalogueController';
import { ApiError } from '../services/errors';
import { MOCK_PRODUCTS } from '../services/mock/fixtures';
import { deferred, until } from './helpers/sessionFixture';
import type { Page, ProductDto } from '../schemas/api';

const a = MOCK_PRODUCTS[0]!;
const b = MOCK_PRODUCTS[1]!;
const c = { ...a, id: '33333333-3333-4333-8333-333333333335', title: 'Autre annonce fictive' };
const page = (items: ProductDto[], nextCursor: string | null = null) => ({ items, nextCursor });
const loader = () => jest.fn<ReturnType<LoadProducts>, Parameters<LoadProducts>>();

it('loads an empty catalogue without trying another page', async () => {
  const load = loader().mockResolvedValue(page([]));
  const model = createCatalogueController(load, 'mock');
  await model.start();
  expect(model.getSnapshot()).toMatchObject({ initialized: true, phase: 'idle', items: [], nextCursor: null, error: null });
  await model.loadMore();
  expect(load).toHaveBeenCalledTimes(1);
});

it('uses opaque cursors and deduplicates within and across pages without changing order or decimal prices', async () => {
  const load = loader().mockResolvedValueOnce(page([a, a], 'opaque_A'))
    .mockResolvedValueOnce(page([a, b, b]));
  const model = createCatalogueController(load, 'mock');
  await model.start();
  await model.loadMore();
  expect(load.mock.calls[0]![0]).toEqual({ limit: 20, sort: 'newest' });
  expect(load.mock.calls[1]![0]).toEqual({ limit: 20, sort: 'newest', cursor: 'opaque_A' });
  expect(model.getSnapshot().items).toEqual([a, b]);
  expect(model.getSnapshot().items[0]!.price).toBe(a.price);
});

it('coalesces simultaneous initial loads and pagination callbacks', async () => {
  const first = deferred<Page<ProductDto>>();
  const second = deferred<Page<ProductDto>>();
  const load = loader().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const model = createCatalogueController(load, 'mock');
  const initial = model.start();
  expect(model.start()).toBe(initial);
  await until(() => load.mock.calls.length === 1);
  first.resolve(page([a], 'opaque_A'));
  await initial;
  const more = model.loadMore();
  expect(model.loadMore(true)).toBe(more);
  await until(() => load.mock.calls.length === 2);
  second.resolve(page([b]));
  await more;
  expect(load).toHaveBeenCalledTimes(2);
});

it('preserves products and cursor on a pagination failure, then retries only that page explicitly', async () => {
  const load = loader().mockResolvedValueOnce(page([a], 'opaque_A'))
    .mockRejectedValueOnce(new ApiError('server')).mockResolvedValueOnce(page([b]));
  const model = createCatalogueController(load, 'mock');
  await model.start();
  await model.loadMore();
  expect(model.getSnapshot()).toMatchObject({ items: [a], nextCursor: 'opaque_A', error: { scope: 'more', value: { kind: 'server' } } });
  await model.loadMore(true);
  expect(load).toHaveBeenCalledTimes(2);
  await model.retry();
  expect(load.mock.calls[2]![0]?.cursor).toBe('opaque_A');
  expect(model.getSnapshot()).toMatchObject({ items: [a, b], nextCursor: null, error: null });
});

it('refreshes from the beginning, replaces old pages and resets cursor history', async () => {
  const load = loader().mockResolvedValueOnce(page([a], 'opaque_A'))
    .mockResolvedValueOnce(page([b])).mockResolvedValueOnce(page([c], 'opaque_A'));
  const model = createCatalogueController(load, 'mock');
  await model.start();
  await model.loadMore();
  await model.refresh();
  expect(load.mock.calls[2]![0]).toEqual({ limit: 20, sort: 'newest' });
  expect(model.getSnapshot()).toMatchObject({ items: [c], nextCursor: 'opaque_A', error: null });
});

it('aborts an old page and ignores its late result after a refresh', async () => {
  const late = deferred<Page<ProductDto>>();
  const load = loader().mockResolvedValueOnce(page([a], 'opaque_A'))
    .mockReturnValueOnce(late.promise).mockResolvedValueOnce(page([c]));
  const model = createCatalogueController(load, 'mock');
  await model.start();
  const more = model.loadMore();
  await until(() => load.mock.calls.length === 2);
  const signal = load.mock.calls[1]![1]!.signal!;
  await model.refresh();
  expect(signal.aborted).toBe(true);
  late.resolve(page([b]));
  await more;
  expect(model.getSnapshot().items).toEqual([c]);
});

it('keeps previous results visible on a failed refresh and retries the first page', async () => {
  const load = loader().mockResolvedValueOnce(page([a], 'opaque_A'))
    .mockRejectedValueOnce(new ApiError('network')).mockResolvedValueOnce(page([c]));
  const model = createCatalogueController(load, 'mock');
  await model.start();
  await model.refresh();
  expect(model.getSnapshot()).toMatchObject({ items: [a], nextCursor: 'opaque_A', error: { scope: 'refresh' } });
  await model.loadMore(true);
  expect(load).toHaveBeenCalledTimes(2);
  await model.retry();
  expect(load.mock.calls[2]![0]?.cursor).toBeUndefined();
  expect(model.getSnapshot().items).toEqual([c]);
});

it('rejects repeated/cyclic cursors without appending the invalid page', async () => {
  const load = loader().mockResolvedValueOnce(page([a], 'opaque_A'))
    .mockResolvedValueOnce(page([b], 'opaque_B')).mockResolvedValueOnce(page([c], 'opaque_A'));
  const model = createCatalogueController(load, 'mock');
  await model.start(); await model.loadMore(); await model.loadMore();
  expect(model.getSnapshot()).toMatchObject({ items: [a, b], nextCursor: 'opaque_B', error: { value: { kind: 'invalid_response' } } });
});

it('pauses automatic loading when a page only repeats products, but allows an explicit next page', async () => {
  const load = loader().mockResolvedValueOnce(page([a], 'opaque_A'))
    .mockResolvedValueOnce(page([a], 'opaque_B')).mockResolvedValueOnce(page([c]));
  const model = createCatalogueController(load, 'mock');
  await model.start(); await model.loadMore(true); await model.loadMore(true);
  expect(load).toHaveBeenCalledTimes(2);
  expect(model.getSnapshot().autoPaused).toBe(true);
  await model.loadMore();
  expect(model.getSnapshot().items).toEqual([a, c]);
});

it('honors a server deadline without scheduling a retry or exposing unknown exceptions', async () => {
  let clock = 0;
  const load = loader().mockRejectedValueOnce(new ApiError('rate_limited', { retryAt: 5000 }))
    .mockRejectedValueOnce(new Error('private fixture exception'));
  const model = createCatalogueController(load, 'mock', () => clock);
  await model.start(); await model.retry();
  expect(load).toHaveBeenCalledTimes(1);
  clock = 5000;
  await model.retry();
  expect(model.getSnapshot().error?.value).toMatchObject({ kind: 'network', source: 'mock' });
  expect(model.getSnapshot().error?.value.message).not.toContain('private fixture');
});

it('cancels on disposal and never publishes a response after stop', async () => {
  const late = deferred<Page<ProductDto>>();
  const load = loader().mockReturnValue(late.promise);
  const model = createCatalogueController(load, 'mock');
  const pending = model.start();
  await until(() => load.mock.calls.length === 1);
  model.stop();
  expect(load.mock.calls[0]![1]!.signal!.aborted).toBe(true);
  late.resolve(page([a]));
  await pending;
  expect(model.getSnapshot().items).toEqual([]);
});
