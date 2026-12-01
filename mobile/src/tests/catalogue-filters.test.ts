import { AxiosHeaders, type AxiosAdapter } from 'axios';
import { defaultDraft, validateFilters } from '../features/catalogue/filters';
import { createCatalogueController, type LoadProducts } from '../features/catalogue/catalogueController';
import { productsQuery, type Page, type ProductDto } from '../schemas/api';
import { createCategoriesService } from '../services/categories';
import { createHttpClient } from '../services/http';
import { ApiError } from '../services/errors';
import { MOCK_CATEGORY, MOCK_PRODUCTS } from '../services/mock/fixtures';
import { deferred, until } from './helpers/sessionFixture';

const a = MOCK_PRODUCTS[0]!;
const b = MOCK_PRODUCTS[1]!;
const page = (items: ProductDto[], nextCursor: string | null = null) => ({ items, nextCursor });
const loader = () => jest.fn<ReturnType<LoadProducts>, Parameters<LoadProducts>>();

it('combines canonical criteria while preserving decimal values exactly', () => {
  expect(validateFilters({ ...defaultDraft, q: ' Clavier ', categoryId: MOCK_CATEGORY.id.toUpperCase(),
    minPrice: '0,10', maxPrice: '1000000', sort: 'price_asc' })).toEqual({ errors: {}, value: {
    q: 'Clavier', categoryId: MOCK_CATEGORY.id, minPrice: '0.10', maxPrice: '1000000.00', sort: 'price_asc',
  } });
  expect(validateFilters({ ...defaultDraft, q: '   ', minPrice: '  ', maxPrice: '' }).value).toEqual({ sort: 'newest' });
});

it.each(['-1', '0', '0.00', '0.001', '12.345', '01.00', '1e2', 'NaN', 'Infinity', '1000000.01', '1000001', '1,2,3'])(
  'refuses the invalid price %s without rounding it', (minPrice) => {
    const result = validateFilters({ ...defaultDraft, minPrice });
    expect(result.value).toBeNull(); expect(result.errors.minPrice).toBeTruthy();
  },
);

it('checks inclusive boundaries, cross-field bounds, search length, identifiers and allowed sorting', () => {
  expect(validateFilters({ ...defaultDraft, minPrice: '0.01', maxPrice: '0,01' }).value)
    .toMatchObject({ minPrice: '0.01', maxPrice: '0.01' });
  expect(validateFilters({ ...defaultDraft, minPrice: '0.11', maxPrice: '0.10' }).errors.maxPrice).toBeTruthy();
  expect(validateFilters({ ...defaultDraft, q: 'a'.repeat(101) }).errors.q).toBeTruthy();
  expect(validateFilters({ ...defaultDraft, q: '😀'.repeat(100) }).value?.q).toBe('😀'.repeat(100));
  expect(validateFilters({ ...defaultDraft, categoryId: '../private', sort: 'arbitrary' }).errors)
    .toMatchObject({ categoryId: expect.any(String), sort: expect.any(String) });
  expect(productsQuery.safeParse({ q: 'a'.repeat(101) }).success).toBe(false);
});

it('uses each combined filter for pagination and starts from the first page when any criterion changes', async () => {
  const load = loader().mockResolvedValueOnce(page([a], 'old_cursor'))
    .mockResolvedValueOnce(page([b], 'new_cursor')).mockResolvedValueOnce(page([a]))
    .mockResolvedValueOnce(page([]));
  const model = createCatalogueController(load, 'mock');
  await model.start();
  const filters = { q: 'fictif', categoryId: MOCK_CATEGORY.id, minPrice: '0.10', maxPrice: '300.00', sort: 'price_desc' as const };
  await model.search(filters);
  expect(load.mock.calls[1]![0]).toEqual({ ...filters, limit: 20 });
  expect(model.getSnapshot().items).toEqual([b]);
  await model.loadMore();
  expect(load.mock.calls[2]![0]).toEqual({ ...filters, limit: 20, cursor: 'new_cursor' });
  await model.search({ ...filters, q: 'absent' });
  expect(load.mock.calls[3]![0]).toEqual({ ...filters, q: 'absent', limit: 20 });
  expect(model.getSnapshot()).toMatchObject({ initialized: true, items: [], nextCursor: null });
});

it('invalidates a page immediately while edited criteria are still waiting to be applied', async () => {
  const late = deferred<Page<ProductDto>>();
  const load = loader().mockResolvedValueOnce(page([a], 'old_cursor')).mockReturnValueOnce(late.promise);
  const model = createCatalogueController(load, 'mock');
  await model.start(); const old = model.loadMore();
  await until(() => load.mock.calls.length === 2);
  model.prepareSearch();
  expect(load.mock.calls[1]![1]!.signal!.aborted).toBe(true);
  late.resolve(page([b])); await old;
  await model.loadMore(true); await model.refresh();
  expect(load).toHaveBeenCalledTimes(2);
  expect(model.getSnapshot()).toMatchObject({ searchPending: true, items: [], nextCursor: null });
});

it('ignores responses arriving out of order for two successive searches', async () => {
  const old = deferred<Page<ProductDto>>();
  const current = deferred<Page<ProductDto>>();
  const load = loader().mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
  const model = createCatalogueController(load, 'mock');
  const first = model.search({ q: 'ancien' });
  await until(() => load.mock.calls.length === 1);
  const second = model.search({ q: 'courant' });
  await until(() => load.mock.calls.length === 2);
  current.resolve(page([b])); await second;
  old.resolve(page([a], 'old_cursor')); await first;
  expect(model.getSnapshot()).toMatchObject({ items: [b], nextCursor: null, error: null });
});

it('does not bypass a server deadline by changing or resetting criteria', async () => {
  let clock = 0;
  const load = loader().mockRejectedValueOnce(new ApiError('rate_limited', { retryAt: 5000 }))
    .mockResolvedValueOnce(page([b]));
  const model = createCatalogueController(load, 'mock', () => clock);
  await model.start(); await model.search({ q: 'fictif' });
  expect(load).toHaveBeenCalledTimes(1);
  expect(model.getSnapshot().error?.value.retryAt).toBe(5000);
  clock = 5000; await model.retry();
  expect(load.mock.calls[1]![0]).toEqual({ q: 'fictif', sort: 'newest', limit: 20 });
});

it('consumes the current public CategoryList contract without query parameters or bearer', async () => {
  const adapter: AxiosAdapter = jest.fn(async (config) => {
    expect(config.params).toBeUndefined();
    expect(config.headers.get('Authorization')).toBeUndefined();
    return { status: 200, statusText: 'Test', config, headers: new AxiosHeaders(), data: { items: [MOCK_CATEGORY] } };
  });
  const service = createCategoriesService(createHttpClient({
    mode: 'real', baseURL: 'https://api.example.invalid/api/v1', timeoutMs: 1000,
  }, { adapter, accessToken: () => 'private-fixture-token' }));
  await expect(service.list()).resolves.toEqual({ items: [MOCK_CATEGORY] });
});

it.each([
  { items: [MOCK_CATEGORY], nextCursor: null }, { items: [{ ...MOCK_CATEGORY, id: 'invalid' }] },
  { items: [MOCK_CATEGORY, MOCK_CATEGORY] }, { items: Array.from({ length: 101 }, () => MOCK_CATEGORY) },
])('rejects malformed category references', async (data) => {
  const adapter: AxiosAdapter = async (config) => ({ status: 200, statusText: 'Test', config, headers: {}, data });
  const service = createCategoriesService(createHttpClient({
    mode: 'real', baseURL: 'https://api.example.invalid/api/v1', timeoutMs: 1000,
  }, { adapter }));
  await expect(service.list()).rejects.toMatchObject({ kind: 'invalid_response' });
});
