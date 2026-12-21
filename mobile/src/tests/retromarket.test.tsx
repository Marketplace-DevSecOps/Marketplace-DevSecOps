import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccountForm } from '../features/auth/AccountForm';
import { formatMAD, catalogueColumns } from '../theme/format';
import { CatalogueList } from '../features/catalogue/CatalogueList';
import { SEARCH_DELAY_MS } from '../features/catalogue/filters';
import { MOCK_PRODUCTS } from '../services/mock/fixtures';

it.each([['0.01', '0,01 MAD'], ['1250.50', '1\u202f250,50 MAD'], ['1000000.00', '1\u202f000\u202f000,00 MAD']])('formats exact decimal %s without rounding', (value, label) => {
  expect(formatMAD(value)).toBe(label);
});
it('adapts the grid to small screens, tablets and 200 percent system type', () => {
  expect(catalogueColumns(320, 1)).toBe(1);
  expect(catalogueColumns(390, 1)).toBe(2);
  expect(catalogueColumns(768, 1)).toBe(3);
  expect(catalogueColumns(768, 2)).toBe(1);
});
it('keeps the entire accessible description for long names, titles and a maximum price', async () => {
  const fixture = MOCK_PRODUCTS[0]!;
  const title = 'Fauteuil 🪑 '.repeat(10).trim();
  const displayName = 'Artisan '.repeat(6).trim();
  const item = { ...fixture, title, seller: { ...fixture.seller, displayName }, price: '1000000.00' };
  await render(<CatalogueList source="mock" load={async () => ({ items: [item], nextCursor: null })}
    loadCategories={async () => ({ items: [] })} />);
  const card = screen.getByRole('link', { name: /Fauteuil/ });
  expect(card.props.accessibilityLabel).toContain(title);
  expect(card.props.accessibilityLabel).toContain(displayName);
  expect(card.props.accessibilityLabel).toContain(formatMAD(item.price));
});
async function registration(secret: string) {
  const submit = jest.fn(async () => undefined);
  await render(<AccountForm mode="register" submit={submit} onSuccess={jest.fn()} />);
  await fireEvent.changeText(screen.getByLabelText('Nom public'), 'Compte de test');
  await fireEvent.changeText(screen.getByLabelText('Adresse e-mail'), 'fictif@example.invalid');
  await fireEvent.changeText(screen.getByLabelText('Mot de passe'), secret);
  await fireEvent.changeText(screen.getByLabelText('Confirmation du mot de passe'), secret);
  return submit;
}
it.each([11, 12, 128, 129])('keeps the registration boundary of %i Unicode characters', async count => {
  const submit = await registration('😀'.repeat(count));
  await fireEvent.press(screen.getByRole('button', { name: 'Créer mon compte' }));
  expect(submit).toHaveBeenCalledTimes(count >= 12 && count <= 128 ? 1 : 0);
});
it('explains an eight-character registration and preserves the password when revealed', async () => {
  const submit = await registration('abcd1234');
  expect(screen.getByText('Mot de passe trop court. Vous avez saisi 8 caractères sur les 12 requis.')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Afficher mot de passe' }));
  expect(screen.getByLabelText('Mot de passe')).toHaveProp('secureTextEntry', false);
  expect(screen.getByLabelText('Mot de passe')).toHaveProp('value', 'abcd1234');
  await fireEvent.press(screen.getByRole('button', { name: 'Masquer mot de passe' }));
  expect(screen.getByLabelText('Mot de passe')).toHaveProp('value', 'abcd1234');
  await fireEvent.press(screen.getByRole('button', { name: 'Créer mon compte' }));
  expect(submit).not.toHaveBeenCalled();
  expect(screen.getByRole('alert', { name: 'Le mot de passe doit contenir au moins 12 caractères.' })).toBeVisible();
});
it('keeps an existing eight-character login valid', async () => {
  const submit = jest.fn(async () => undefined);
  await render(<AccountForm mode="login" submit={submit} />);
  await fireEvent.changeText(screen.getByLabelText('Adresse e-mail'), 'fictif@example.invalid');
  await fireEvent.changeText(screen.getByLabelText('Mot de passe'), 'abcd1234');
  await fireEvent.press(screen.getByRole('button', { name: 'Se connecter' }));
  expect(submit).toHaveBeenCalledWith({ email: 'fictif@example.invalid', password: 'abcd1234' });
});
it('closes immediate filters without a second request and clears the entire search', async () => {
  jest.useFakeTimers();
  try {
    const load = jest.fn(async () => ({ items: MOCK_PRODUCTS, nextCursor: null }));
    await render(<CatalogueList load={load} source="mock" loadCategories={async () => ({ items: [] })} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Filtres' }));
    await fireEvent.changeText(screen.getByLabelText('Prix minimum (MAD)'), '0,10');
    await act(async () => { await jest.advanceTimersByTimeAsync(SEARCH_DELAY_MS); });
    expect(load).toHaveBeenCalledTimes(2);
    await fireEvent.press(screen.getByRole('button', { name: 'Voir les annonces' }));
    await act(async () => { await jest.advanceTimersByTimeAsync(SEARCH_DELAY_MS); });
    expect(load).toHaveBeenCalledTimes(2);
    await fireEvent.changeText(screen.getByLabelText('Rechercher des produits'), 'clavier');
    await fireEvent.press(screen.getByRole('button', { name: 'Effacer la recherche' }));
    expect(screen.getByLabelText('Rechercher des produits')).toHaveProp('value', '');
  } finally { jest.useRealTimers(); }
});
