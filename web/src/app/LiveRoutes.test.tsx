import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App, { Catalog } from './App';
import { api, ApiError, clearSession, getAccessToken, setAccessToken } from '../services/api';
import { registrationSchema } from '../domain';

vi.hoisted(() => vi.stubEnv('VITE_DEMO_MODE', 'false'));

const user = { id: crypto.randomUUID(), name: 'Samira', displayName: 'Samira', role: 'USER',
  email: 'samira@example.test', createdAt: new Date().toISOString() };
const category = { id: crypto.randomUUID(), label: 'Maison' };
const listing = {
  id: crypto.randomUUID(), title: 'Fauteuil', description: 'En bon état', categoryId: category.id,
  seller: { id: user.id, displayName: user.name }, price: '120.00', currency: 'MAD' as const,
  createdAt: user.createdAt, updatedAt: user.createdAt, version: 3, images: [], status: 'ACTIVE' as const,
};
const empty = { items: [], nextCursor: null };
function CurrentPath() { return <output data-testid="path">{useLocation().pathname}</output>; }
function mount(path: string) {
  render(<MemoryRouter initialEntries={[path]}><CurrentPath/><App/></MemoryRouter>);
}
beforeEach(() => {
  vi.spyOn(api, 'categories').mockResolvedValue({ items: [category] });
  vi.spyOn(api, 'products').mockResolvedValue(empty);
  vi.spyOn(api, 'myProducts').mockResolvedValue(empty);
  vi.spyOn(api, 'restore').mockResolvedValue(user);
});
afterEach(() => {
  cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); clearSession();
  document.cookie = 'mp_csrf=; Max-Age=0; path=/';
});

it('keeps the protected URL while restoring the session', async () => {
  let finish!: (value: typeof user) => void;
  vi.mocked(api.restore).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  mount('/profil');
  expect(screen.getByTestId('path')).toHaveTextContent('/profil');
  finish(user);
  await screen.findByRole('button', { name: 'Se déconnecter' });
  expect(screen.getByTestId('path')).toHaveTextContent('/profil');
});

it('preserves the renewed session if the retried request is throttled', async () => {
  document.cookie = 'mp_csrf=example; path=/';
  setAccessToken('expired');
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({}, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ accessToken: 'renewed', expiresIn: 600 }))
    .mockResolvedValueOnce(Response.json({}, { status: 429 }));
  vi.stubGlobal('fetch', fetcher);
  await expect(api.me()).rejects.toMatchObject({ status: 429 });
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(getAccessToken()).toBe('renewed');
});

it('loads the owner version from a later page for direct edits', async () => {
  vi.mocked(api.myProducts).mockImplementation(async cursor => cursor
    ? { items: [listing], nextCursor: null }
    : { items: [{ ...listing, id: crypto.randomUUID() }], nextCursor: 'after' });
  mount('/annonces/' + listing.id + '/modifier');
  expect(await screen.findByLabelText('Titre')).toHaveValue('Fauteuil');
  expect(api.myProducts).toHaveBeenCalledWith('after', expect.any(AbortSignal), 'ACTIVE');
});

it('filters by status and never renders edit or delete for a removed listing', async () => {
  vi.mocked(api.myProducts).mockResolvedValue({ items: [{ ...listing, status: 'REMOVED' }], nextCursor: null });
  mount('/profil?statut=retirees');
  await screen.findByText('Annonce retirée');
  expect(api.myProducts).toHaveBeenCalledWith(undefined, expect.any(AbortSignal), 'REMOVED');
  expect(screen.queryByRole('link', { name: 'Modifier' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Supprimer' })).toBeNull();
});

it('keeps 100 Unicode code points and ignores a late pagination response after a filter change', async () => {
  const query = 'é'.repeat(99) + '📚';
  let finish!: () => void;
  vi.mocked(api.products).mockResolvedValueOnce({ items: [listing], nextCursor: 'more' })
    .mockImplementationOnce(() => new Promise(resolve => {
      finish = () => resolve({ items: [{ ...listing, id: crypto.randomUUID(), title: 'Page obsolète' }], nextCursor: null });
    }));
  render(<MemoryRouter initialEntries={['/catalogue?q=' + encodeURIComponent(query)]}>
    <Catalog products={[]} demo={false} categories={[category]}/>
  </MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: /Charger plus/ }));
  expect(vi.mocked(api.products).mock.calls[0]?.[0]?.q).toBe(query);
  fireEvent.change(screen.getByLabelText('Trier par'), { target: { value: 'price-up' } });
  await waitFor(() => expect(api.products).toHaveBeenCalledTimes(3));
  expect(vi.mocked(api.products).mock.calls[1]?.[1]?.aborted).toBe(true);
  finish();
  await waitFor(() => expect(screen.queryByText('Fauteuil')).toBeNull());
  expect(screen.queryByText('Page obsolète')).toBeNull();
});

it('gives actionable registration errors without submitting short or mismatched passwords', async () => {
  const register = vi.spyOn(api, 'register').mockRejectedValue(new ApiError(409, 'CONFLICT'));
  mount('/inscription');
  const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const submit = await screen.findByRole('button', { name: /Créer mon compte/ });
  fill('Nom public', user.name);
  fill('Adresse e-mail', 'invalid');
  fireEvent.click(submit);
  expect(screen.getByRole('alert')).toHaveTextContent('adresse e-mail valide');
  fill('Adresse e-mail', user.email);
  fill('Mot de passe', 'abcd1234');
  fireEvent.click(submit);
  expect(screen.getByRole('alert')).toHaveTextContent('au moins 12 caractères');
  expect(screen.getByLabelText('Mot de passe')).toHaveFocus();
  fill('Mot de passe', 'é'.repeat(12));
  fill('Confirmer le mot de passe', 'x'.repeat(12));
  fireEvent.click(submit);
  expect(screen.getByRole('alert')).toHaveTextContent('ne correspondent pas');
  expect(register).not.toHaveBeenCalled();
  fill('Confirmer le mot de passe', 'é'.repeat(12));
  fireEvent.click(submit);
  await screen.findByText(/Impossible de créer ce compte/);
  expect(register).toHaveBeenCalledOnce();
});

it('counts password characters like the server, including supplementary Unicode', () => {
  for (const length of [11, 12, 128, 129]) {
    const password = '🔑'.repeat(length);
    expect(registrationSchema.safeParse({ name: user.name, email: user.email, password, confirmation: password }).success)
      .toBe(length === 12 || length === 128);
  }
});
