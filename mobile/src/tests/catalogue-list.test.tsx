import { act, fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { AxiosHeaders, type AxiosAdapter } from 'axios';
import { CatalogueList } from '../features/catalogue/CatalogueList';
import type { LoadProducts } from '../features/catalogue/catalogueController';
import { ApiError } from '../services/errors';
import { createHttpClient } from '../services/http';
import { createProductsService } from '../services/products';
import { readApiConfig } from '../services/config';
import { MOCK_PRODUCTS } from '../services/mock/fixtures';
import type { Page, ProductDto } from '../schemas/api';
import { deferred } from './helpers/sessionFixture';

const a = { ...MOCK_PRODUCTS[0]!, price: '0.10' };
const b = MOCK_PRODUCTS[1]!;
const page = (items: ProductDto[], nextCursor: string | null = null) => ({ items, nextCursor });
const loader = () => jest.fn<ReturnType<LoadProducts>, Parameters<LoadProducts>>();
const more = () => screen.getByRole('button', { name: 'Afficher plus de produits' });
const refresh = () => screen.getByRole('button', { name: 'Actualiser le catalogue' });
const card = (title: string) => screen.getByRole('link', { name: new RegExp(title) });

it('shows initial loading, then an empty catalogue with an accessible refresh action', async () => {
  const pending = deferred<Page<ProductDto>>();
  const load = loader().mockReturnValueOnce(pending.promise).mockResolvedValueOnce(page([a]));
  await render(<CatalogueList load={load} source="mock" />);
  expect(screen.getByText('Chargement du catalogue…')).toBeVisible();
  expect(refresh()).toBeDisabled();
  await act(async () => { pending.resolve(page([])); });
  expect(screen.getByText('Aucun produit disponible')).toBeVisible();
  expect(screen.queryByText('Fin du catalogue.')).toBeNull();
  await userEvent.setup().press(refresh());
  expect(card(a.title)).toBeVisible();
  expect(load.mock.calls[1]![0]?.cursor).toBeUndefined();
});

it('loads the next page, displays exact decimal prices and removes repeated cards', async () => {
  const pending = deferred<Page<ProductDto>>();
  const load = loader().mockResolvedValueOnce(page([a, a], 'opaque_A')).mockReturnValueOnce(pending.promise);
  await render(<CatalogueList load={load} source="mock" />);
  expect(screen.getAllByRole('link', { name: new RegExp(a.title) })).toHaveLength(1);
  expect(card(a.title).props.accessibilityLabel).toContain('0.10 MAD');
  expect(card(a.title).props.accessibilityLabel).toContain(a.seller.displayName);
  await userEvent.setup().press(more());
  expect(screen.getByText('Chargement de la suite…')).toBeVisible();
  await fireEvent(screen.getByTestId('catalogue-list'), 'endReached');
  expect(load).toHaveBeenCalledTimes(2);
  await act(async () => { pending.resolve(page([a, b, b])); });
  expect(screen.getAllByRole('link', { name: new RegExp(a.title) })).toHaveLength(1);
  expect(screen.getAllByRole('link', { name: new RegExp(b.title) })).toHaveLength(1);
  expect(screen.getByText('Fin du catalogue.')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Afficher plus de produits' })).toBeNull();
});

it('preserves the list on pagination failure and retries the same cursor explicitly', async () => {
  const load = loader().mockResolvedValueOnce(page([a], 'opaque_A'))
    .mockRejectedValueOnce(new ApiError('server')).mockResolvedValueOnce(page([b]));
  await render(<CatalogueList load={load} source="mock" />);
  await fireEvent(screen.getByTestId('catalogue-list'), 'endReached');
  await waitFor(() => expect(screen.getByText('Suite du catalogue indisponible')).toBeVisible());
  expect(card(a.title)).toBeVisible();
  await fireEvent(screen.getByTestId('catalogue-list'), 'endReached');
  expect(load).toHaveBeenCalledTimes(2);
  await userEvent.setup().press(screen.getByRole('button', { name: 'Réessayer' }));
  expect(load.mock.calls[2]![0]?.cursor).toBe('opaque_A');
  expect(card(b.title)).toBeVisible();
});

it('refreshes with the native gesture and keeps the previous results if refresh fails', async () => {
  const pending = deferred<Page<ProductDto>>();
  const load = loader().mockResolvedValueOnce(page([a], 'opaque_A')).mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(page([b]));
  await render(<CatalogueList load={load} source="mock" />);
  await fireEvent(screen.getByTestId('catalogue-list'), 'refresh');
  expect(refresh()).toBeDisabled();
  expect(card(a.title)).toBeVisible();
  await act(async () => { pending.reject(new ApiError('network')); });
  expect(screen.getByText('Actualisation impossible')).toBeVisible();
  expect(card(a.title)).toBeVisible();
  await userEvent.setup().press(screen.getByRole('button', { name: 'Réessayer' }));
  expect(load.mock.calls[2]![0]).toEqual({ limit: 20, sort: 'newest' });
  expect(card(b.title)).toBeVisible();
  expect(screen.queryByRole('link', { name: new RegExp(a.title) })).toBeNull();
});

it('aborts a replaced data source and ignores its obsolete response', async () => {
  const pending = deferred<Page<ProductDto>>();
  const old = loader().mockReturnValue(pending.promise);
  const current = loader().mockResolvedValue(page([b]));
  const view = await render(<CatalogueList load={old} source="mock" />);
  await view.rerender(<CatalogueList load={current} source="mock" />);
  expect(old.mock.calls[0]![1]!.signal!.aborted).toBe(true);
  await act(async () => { pending.resolve(page([a])); });
  expect(card(b.title)).toBeVisible();
  expect(screen.queryByRole('link', { name: new RegExp(a.title) })).toBeNull();
});

it.each(['initial', 'more'] as const)('rejects a malformed %s API response before displaying it', async (scope) => {
  const invalid = { items: [{ ...b, price: 12.34 }], nextCursor: null };
  const bodies: unknown[] = scope === 'initial' ? [invalid] : [page([a], 'opaque_A'), invalid];
  const adapter: AxiosAdapter = jest.fn(async (config) => ({
    status: 200, statusText: 'OK', headers: new AxiosHeaders(), config, data: bodies.shift(),
  }));
  const service = createProductsService(createHttpClient(readApiConfig({
    mode: 'real', url: 'https://api.example.invalid/api/v1',
  }), { adapter }));
  await render(<CatalogueList load={service.list} source="real" />);
  if (scope === 'more') await userEvent.setup().press(more());
  expect(screen.getByText(scope === 'initial' ? 'Catalogue indisponible' : 'Suite du catalogue indisponible')).toBeVisible();
  expect(screen.queryByRole('link', { name: new RegExp(b.title) })).toBeNull();
  if (scope === 'more') expect(card(a.title)).toBeVisible();
  expect(adapter).toHaveBeenCalledTimes(scope === 'initial' ? 1 : 2);
});
