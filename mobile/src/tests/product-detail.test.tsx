import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AxiosHeaders, type AxiosAdapter } from 'axios';
import { Slot } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { ProductDetail } from '../features/products/ProductDetail';
import type { LoadProduct } from '../features/products/useProduct';
import type { LoadCategories } from '../features/catalogue/useCategories';
import { SessionProvider } from '../features/auth/SessionProvider';
import { createHttpClient } from '../services/http';
import { createProductsService } from '../services/products';
import { ApiError } from '../services/errors';
import { MOCK_CATEGORY, MOCK_PRODUCTS } from '../services/mock/fixtures';
import type { ProductDto } from '../schemas/api';
import { deferred, fixture, LOGIN_A, USER_A } from './helpers/sessionFixture';

const a = MOCK_PRODUCTS[0]!;
const b = MOCK_PRODUCTS[1]!;
const loader = () => jest.fn<ReturnType<LoadProduct>, Parameters<LoadProduct>>();
const refs = () => jest.fn<ReturnType<LoadCategories>, Parameters<LoadCategories>>()
  .mockResolvedValue({ items: [MOCK_CATEGORY] });

it('loads a public product, exact price, category and seller, rendering markup only as text', async () => {
  const description = '<script>alert("fictif")</script>\n<a href="https://example.invalid">Texte brut</a>';
  const load = loader().mockResolvedValue({ ...a, description, price: '0.10' });
  await render(<ProductDetail id={a.id} load={load} loadCategories={refs()} source="mock" />);
  expect(screen.getByRole('header', { name: a.title })).toBeVisible();
  expect(screen.getByText(description)).toBeVisible();
  expect(screen.getByLabelText('Prix : 0,10 MAD')).toBeVisible();
  expect(screen.getByText('Catégorie : ' + MOCK_CATEGORY.label)).toBeVisible();
  expect(screen.getByText('Vendeur : ' + a.seller.displayName)).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Texte brut' })).toBeNull();
  expect(screen.getByRole('link', { name: 'Contacter le vendeur' })).toBeVisible();
  expect(screen.getByText(/Aucun message n’est envoyé/)).toBeVisible();
});

it('shows a cancellable loading state and coalesces repeated refresh presses', async () => {
  const pending = deferred<ProductDto>();
  const load = loader().mockResolvedValueOnce(a).mockReturnValueOnce(pending.promise);
  const view = await render(<ProductDetail id={a.id} load={load} loadCategories={refs()} source="mock" />);
  const refresh = screen.getByRole('button', { name: 'Actualiser le produit' });
  await fireEvent.press(refresh); await fireEvent.press(refresh);
  expect(load).toHaveBeenCalledTimes(2);
  expect(screen.getByText('Chargement du produit…')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Contacter le vendeur' })).toBeNull();
  await view.unmount();
  expect(load.mock.calls[1]![1]!.signal!.aborted).toBe(true);
  await act(async () => { pending.resolve(a); });
});

it('uses the same unavailable state for an absent or removed product and retries explicitly', async () => {
  const load = loader().mockRejectedValueOnce(new ApiError('not_found')).mockResolvedValueOnce(a);
  const categories = refs();
  await render(<ProductDetail id={a.id} load={load} loadCategories={categories} source="real" />);
  expect(screen.getByRole('alert', { name: 'Produit indisponible' })).toBeVisible();
  expect(screen.getByText('Ce produit est absent ou a été retiré du catalogue.')).toBeVisible();
  expect(categories).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Réessayer le produit' }));
  expect(screen.getByRole('header', { name: a.title })).toBeVisible();
  expect(load).toHaveBeenCalledTimes(2);
});

it('removes a previously visible product when refresh says it was withdrawn', async () => {
  const load = loader().mockResolvedValueOnce(a).mockRejectedValueOnce(new ApiError('not_found'));
  await render(<ProductDetail id={a.id} load={load} loadCategories={refs()} source="mock" />);
  await fireEvent.press(screen.getByRole('button', { name: 'Actualiser le produit' }));
  expect(screen.getByRole('alert', { name: 'Produit indisponible' })).toBeVisible();
  expect(screen.queryByRole('header', { name: a.title })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Contacter le vendeur' })).toBeNull();
});

it.each(['forbidden', 'unauthorized'] as const)('handles %s without rendering unconfirmed product data', async (kind) => {
  const load = loader().mockRejectedValue(new ApiError(kind));
  await render(<ProductDetail id={a.id} load={load} loadCategories={refs()} source="real" />);
  expect(screen.getByRole('alert', { name: 'Accès au produit refusé' })).toBeVisible();
  expect(screen.queryByText(a.description)).toBeNull();
});

it.each([{ ...a, price: 0.1 }, { ...a, id: b.id }])('rejects an invalid wire response before showing details', async (data) => {
  const adapter: AxiosAdapter = async (config) => ({ status: 200, statusText: 'Test', config, headers: new AxiosHeaders(), data });
  const service = createProductsService(createHttpClient({ mode: 'real', baseURL: 'https://api.example.invalid/api/v1', timeoutMs: 1000 }, { adapter }));
  await render(<ProductDetail id={a.id} load={service.get} loadCategories={refs()} source="real" />);
  expect(screen.getByRole('alert', { name: 'Chargement du produit impossible' })).toBeVisible();
  expect(screen.queryByText(a.description)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Contacter le vendeur' })).toBeNull();
});

it('does not let a late previous product replace the current detail', async () => {
  const old = deferred<ProductDto>();
  const load = loader().mockReturnValueOnce(old.promise).mockResolvedValueOnce(b);
  const categories = refs();
  const view = await render(<ProductDetail id={a.id} load={load} loadCategories={categories} source="mock" />);
  await view.rerender(<ProductDetail id={b.id} load={load} loadCategories={categories} source="mock" />);
  expect(load.mock.calls[0]![1]!.signal!.aborted).toBe(true);
  await act(async () => { old.resolve(a); });
  expect(screen.getByRole('header', { name: b.title })).toBeVisible();
  expect(screen.queryByRole('header', { name: a.title })).toBeNull();
});

it('keeps product data when the category lookup fails and retries that lookup only', async () => {
  const load = loader().mockResolvedValue(a);
  const categories = refs().mockRejectedValueOnce(new ApiError('network'));
  await render(<ProductDetail id={a.id} load={load} loadCategories={categories} source="mock" />);
  expect(screen.getByRole('header', { name: a.title })).toBeVisible();
  expect(screen.getByRole('alert', { name: 'Catégorie indisponible' })).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Réessayer la catégorie' }));
  expect(screen.getByText('Catégorie : ' + MOCK_CATEGORY.label)).toBeVisible();
  expect(load).toHaveBeenCalledTimes(1);
});

it('provides an honest fallback when the category is no longer in the public reference list', async () => {
  await render(<ProductDetail id={a.id} load={loader().mockResolvedValue(a)}
    loadCategories={refs().mockResolvedValue({ items: [] })} source="mock" />);
  expect(screen.getByText('Catégorie : Non disponible dans la liste publique.')).toBeVisible();
});

it('exposes logout for a validated user and never contacts the seller of an own product', async () => {
  const f = fixture(); await f.service.login(LOGIN_A);
  const load = loader().mockResolvedValue({ ...a, seller: { id: USER_A.id, displayName: USER_A.displayName } });
  await renderRouter({
    _layout: () => <SessionProvider service={f.service}><Slot /></SessionProvider>,
    index: () => <ProductDetail id={a.id} load={load} loadCategories={refs()} source="mock" />,
  });
  expect(screen.getByText('C’est votre annonce')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Contacter le vendeur' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Options du compte' }));
  expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeVisible();
});

it('waits for a product quota deadline and then permits an explicit retry only', async () => {
  jest.useFakeTimers();
  try {
    const load = loader().mockRejectedValueOnce(new ApiError('rate_limited', { retryAt: Date.now() + 2000 }))
      .mockResolvedValueOnce(a);
    const view = await render(<ProductDetail id={a.id} load={load} loadCategories={refs()} source="mock" />);
    expect(screen.getByRole('button', { name: 'Réessayer le produit' })).toBeDisabled();
    await act(async () => { await jest.advanceTimersByTimeAsync(2000); });
    expect(load).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Réessayer le produit' }));
    expect(screen.getByRole('header', { name: a.title })).toBeVisible();
    await view.unmount();
  } finally { jest.useRealTimers(); }
});

it('does not strand a different product behind an old product quota', async () => {
  const load = loader().mockRejectedValueOnce(new ApiError('rate_limited', { retryAt: Date.now() + 60000 })).mockResolvedValueOnce(b);
  const categories = refs(); const view = await render(<ProductDetail id={a.id} load={load} loadCategories={categories} source="mock" />);
  expect(screen.getByRole('button', { name: 'Réessayer le produit' })).toBeDisabled();
  await view.rerender(<ProductDetail id={b.id} load={load} loadCategories={categories} source="mock" />);
  expect(screen.getByRole('header', { name: b.title })).toBeVisible(); expect(load).toHaveBeenCalledTimes(2);
});
