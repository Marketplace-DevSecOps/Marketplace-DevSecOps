import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { CatalogueList } from '../features/catalogue/CatalogueList';
import { SEARCH_DELAY_MS } from '../features/catalogue/filters';
import type { LoadProducts } from '../features/catalogue/catalogueController';
import type { LoadCategories } from '../features/catalogue/useCategories';
import { createServices } from '../services/serviceFactory';
import { readApiConfig } from '../services/config';
import { ApiError } from '../services/errors';
import { MOCK_CATEGORY, MOCK_PRODUCTS } from '../services/mock/fixtures';
import type { Page, ProductDto } from '../schemas/api';
import { deferred } from './helpers/sessionFixture';

const a = MOCK_PRODUCTS[0]!;
const b = MOCK_PRODUCTS[1]!;
const page = (items: ProductDto[], nextCursor: string | null = null) => ({ items, nextCursor });
const loader = () => jest.fn<ReturnType<LoadProducts>, Parameters<LoadProducts>>();
const categories = () => jest.fn<ReturnType<LoadCategories>, Parameters<LoadCategories>>()
  .mockResolvedValue({ items: [MOCK_CATEGORY] });
async function pause() { await act(async () => { await jest.advanceTimersByTimeAsync(SEARCH_DELAY_MS); }); }
async function openFilters() { if (!screen.queryByLabelText(/^Prix minimum/)) await fireEvent.press(screen.getByRole('button', { name: /^Filtres/ })); }
async function edit(label: RegExp | string, value: string) { if (String(label).includes('Prix')) await openFilters(); await fireEvent.changeText(screen.getByLabelText(label), value); }
const search = /^Rechercher des produits/;
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('debounces rapid typing and only submits the last normalized search', async () => {
  const load = loader().mockResolvedValue(page([]));
  await render(<CatalogueList load={load} source="mock" loadCategories={categories()} />);
  await edit(search, 'c'); await edit(search, 'cl'); await edit(search, ' clavier ');
  expect(load).toHaveBeenCalledTimes(1);
  await act(async () => { await jest.advanceTimersByTimeAsync(SEARCH_DELAY_MS - 1); });
  expect(load).toHaveBeenCalledTimes(1);
  await act(async () => { await jest.advanceTimersByTimeAsync(1); });
  expect(load).toHaveBeenCalledTimes(2);
  expect(load.mock.calls[1]![0]).toEqual({ q: 'clavier', sort: 'newest', limit: 20 });
  expect(screen.getByText('Aucun produit disponible')).toBeVisible();
});

it('combines service categories, exact price bounds and allowed sort, then resets every criterion', async () => {
  const api = createServices(readApiConfig({ mode: 'mock' }, true));
  const load = jest.fn(api.products.list);
  const refs = jest.fn(api.categories.list);
  await render(<CatalogueList load={load} source="mock" loadCategories={refs} />);
  await edit(search, 'Clavier');
  await fireEvent.press(screen.getByRole('button', { name: 'Catégorie : Toutes les catégories' }));
  await fireEvent.press(screen.getByRole('radio', { name: MOCK_CATEGORY.label }));
  await edit(/^Prix minimum/, '200,10'); await edit(/^Prix maximum/, '300');
  await fireEvent.press(screen.getByRole('radio', { name: 'Prix croissant' }));
  await pause();
  expect(load).toHaveBeenCalledTimes(2);
  expect(load.mock.calls[1]![0]).toEqual({ q: 'Clavier', categoryId: MOCK_CATEGORY.id,
    minPrice: '200.10', maxPrice: '300.00', sort: 'price_asc', limit: 20 });
  await fireEvent.press(screen.getByRole('button', { name: 'Voir les annonces' }));
  expect(screen.getByRole('link', { name: new RegExp(a.title) })).toBeVisible();
  expect(screen.queryByRole('link', { name: new RegExp(b.title) })).toBeNull();
  expect(refs).toHaveBeenCalledTimes(1);
  await openFilters(); await fireEvent.press(screen.getByRole('button', { name: 'Réinitialiser les filtres' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Fermer les filtres' }));
  expect(screen.getByLabelText(search).props.value).toBe('');
  await openFilters();
  expect(screen.getByLabelText(/^Prix minimum/).props.value).toBe('');
  expect(screen.getByRole('radio', { name: 'Plus récents' })).toBeChecked();
  await pause();
  expect(load.mock.calls[2]![0]).toEqual({ sort: 'newest', limit: 20 });
  if (screen.queryByRole('button', { name: 'Fermer les filtres' })) await fireEvent.press(screen.getByRole('button', { name: 'Fermer les filtres' }));
  expect(screen.getByRole('link', { name: new RegExp(b.title) })).toBeVisible();
});

it('shows accessible invalid-price and inverted-bound errors without issuing requests', async () => {
  const load = loader().mockResolvedValue(page([a]));
  await render(<CatalogueList load={load} source="mock" loadCategories={categories()} />);
  await edit(/^Prix minimum/, '12.345'); await pause();
  expect(screen.getByLabelText(/^Prix minimum/).props.accessibilityLabel).toContain('Erreur');
  expect(screen.getByRole('alert', { name: /Prix entre.*deux décimales/ })).toBeVisible();
  expect(load).toHaveBeenCalledTimes(1);
  await edit(/^Prix minimum/, '200'); await edit(/^Prix maximum/, '100'); await pause();
  expect(screen.getByLabelText(/^Prix maximum/).props.accessibilityLabel).toContain('Erreur');
  expect(load).toHaveBeenCalledTimes(1);
  await edit(/^Prix maximum/, '300'); await pause();
  expect(load).toHaveBeenCalledTimes(2);
  expect(load.mock.calls[1]![0]?.minPrice).toBe('200.00');
});

it('aborts on each edit and cannot display a late old result during debounce or after the new response', async () => {
  const old = deferred<Page<ProductDto>>();
  const current = deferred<Page<ProductDto>>();
  const load = loader().mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
  await render(<CatalogueList load={load} source="mock" loadCategories={categories()} />);
  await edit(search, 'courant');
  expect(load.mock.calls[0]![1]!.signal!.aborted).toBe(true);
  expect(screen.getByLabelText(search).props.editable).not.toBe(false);
  await pause();
  await act(async () => { current.resolve(page([b])); });
  await act(async () => { old.resolve(page([a], 'obsolete_cursor')); });
  expect(screen.getByRole('link', { name: new RegExp(b.title) })).toBeVisible();
  expect(screen.queryByRole('link', { name: new RegExp(a.title) })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Afficher plus de produits' })).toBeNull();
});

it('keeps filter input usable after search failure and retries the current criteria explicitly', async () => {
  const load = loader().mockResolvedValueOnce(page([a])).mockRejectedValueOnce(new ApiError('network'))
    .mockResolvedValueOnce(page([]));
  await render(<CatalogueList load={load} source="mock" loadCategories={categories()} />);
  await edit(search, 'absent'); await pause();
  expect(screen.getByText('Catalogue indisponible')).toBeVisible();
  expect(screen.getByLabelText(search).props.value).toBe('absent');
  await fireEvent.press(screen.getByRole('button', { name: 'Réessayer' }));
  expect(load.mock.calls[2]![0]).toEqual({ q: 'absent', sort: 'newest', limit: 20 });
  expect(screen.getByText('Aucun produit disponible')).toBeVisible();
});

it('shows zero matches returned by the existing mock service for a combined search', async () => {
  const api = createServices(readApiConfig({ mode: 'mock' }, true));
  await render(<CatalogueList load={api.products.list} source="mock" loadCategories={api.categories.list} />);
  await edit(search, 'Clavier'); await edit(/^Prix minimum/, '300,00');
  await pause();
  if (screen.queryByRole('button', { name: 'Fermer les filtres' })) await fireEvent.press(screen.getByRole('button', { name: 'Fermer les filtres' }));
  expect(screen.getByText('Aucun produit disponible')).toBeVisible();
  expect(screen.queryByRole('link', { name: new RegExp(a.title) })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Afficher plus de produits' })).toBeNull();
});

it('ignores an obsolete initial response that arrives before the debounce expires', async () => {
  const old = deferred<Page<ProductDto>>();
  const load = loader().mockReturnValueOnce(old.promise).mockResolvedValueOnce(page([b]));
  await render(<CatalogueList load={load} source="mock" loadCategories={categories()} />);
  await edit(search, 'courant');
  await act(async () => { old.resolve(page([a])); });
  expect(screen.queryByRole('link', { name: new RegExp(a.title) })).toBeNull();
  expect(screen.getByText('Recherche en attente…')).toBeVisible();
  expect(load).toHaveBeenCalledTimes(1);
  await pause();
  if (screen.queryByRole('button', { name: 'Fermer les filtres' })) await fireEvent.press(screen.getByRole('button', { name: 'Fermer les filtres' }));
  expect(screen.getByRole('link', { name: new RegExp(b.title) })).toBeVisible();
});

it('allows text search while categories fail, and offers a separate explicit retry', async () => {
  const load = loader().mockResolvedValue(page([]));
  const refs = categories().mockRejectedValueOnce(new ApiError('server'));
  await render(<CatalogueList load={load} source="mock" loadCategories={refs} />);
  expect(screen.getByText('Catégories indisponibles')).toBeVisible();
  await edit(search, 'fictif'); await pause();
  expect(load).toHaveBeenCalledTimes(2);
  expect(refs).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole('button', { name: 'Réessayer les catégories' }));
  expect(refs).toHaveBeenCalledTimes(2);
  expect(screen.queryByText('Catégories indisponibles')).toBeNull();
});

it('discards the previous pagination cursor on sort and price changes', async () => {
  const load = loader().mockResolvedValueOnce(page([a], 'initial_cursor')).mockResolvedValueOnce(page([b], 'next_cursor'))
    .mockResolvedValueOnce(page([a], 'filtered_cursor')).mockResolvedValueOnce(page([]));
  await render(<CatalogueList load={load} source="mock" loadCategories={categories()} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Afficher plus de produits' }));
  expect(load.mock.calls[1]![0]?.cursor).toBe('initial_cursor');
  await openFilters(); await fireEvent.press(screen.getByRole('radio', { name: 'Prix décroissant' })); await pause();
  expect(load.mock.calls[2]![0]).toEqual({ sort: 'price_desc', limit: 20 });
  await edit(/^Prix minimum/, '0,10'); await pause();
  expect(load.mock.calls[3]![0]).toEqual({ sort: 'price_desc', minPrice: '0.10', limit: 20 });
});

it('cancels the debounce timer when the catalogue unmounts', async () => {
  const load = loader().mockResolvedValue(page([]));
  const view = await render(<CatalogueList load={load} source="mock" loadCategories={categories()} />);
  await edit(search, 'fictif'); await view.unmount(); await pause();
  expect(load).toHaveBeenCalledTimes(1);
});
