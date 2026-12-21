import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App, { Assistant, Auth, Catalog, Detail, Home, LiveMessages, ProductArtwork, ProductForm, Profile } from './App';
import { api } from '../services/api';
import type { Product } from '../domain';

function mount(path = '/') { return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>); }
function CurrentPath() { return <p>Destination: {useLocation().pathname}</p>; }

it('keeps contact errors visible and permits an explicit retry before navigating', async () => {
  const product: Product = { id: '99999999-9999-4999-8999-999999999999', title: 'Fictitious listing',
    description: 'Public fictional text', price: '12.00', currency: 'MAD', category: 'Maison',
    seller: 'Fictitious B', sellerId: '22222222-2222-4222-8222-222222222222', active: true };
  const open = vi.spyOn(api, 'openConversation').mockRejectedValueOnce(new Error('Fictitious refusal'))
    .mockResolvedValue({ id: '33333333-3333-4333-8333-333333333333', productId: product.id,
      buyer: { id: demoUser.id, displayName: demoUser.displayName },
      seller: { id: product.sellerId!, displayName: product.seller }, lastMessage: null, lastMessageSeq: 0,
      createdAt: demoUser.createdAt, updatedAt: demoUser.createdAt });
  try {
    render(<MemoryRouter initialEntries={['/produit/' + product.id]}><Routes>
      <Route path="/produit/:id" element={<Detail products={[product]} user={demoUser} demo={false} categories={[]} />} />
      <Route path="/messages" element={<CurrentPath />} />
    </Routes></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: /Contacter le vendeur/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Fictitious refusal');
    expect(screen.queryByText('Destination: /messages')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Contacter le vendeur/ })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: /Contacter le vendeur/ }));
    expect(await screen.findByText('Destination: /messages')).toBeInTheDocument();
    expect(open).toHaveBeenCalledTimes(2);
  } finally { open.mockRestore(); }
});

it('offers an explicit retry when the first real conversation list fails', async () => {
  const list = vi.spyOn(api, 'conversations').mockRejectedValueOnce(new Error('Fictitious network failure'))
    .mockResolvedValue({ items: [], nextCursor: null });
  render(<MemoryRouter><LiveMessages user={demoUser} /></MemoryRouter>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Fictitious network failure');
  await userEvent.click(screen.getByRole('button', { name: 'Reprendre la connexion' }));
  await waitFor(() => expect(screen.getByText(/Aucune conversation pour le moment/)).toBeInTheDocument());
  expect(list).toHaveBeenCalledTimes(2);
  list.mockRestore();
});

const demoUser = { id: '11111111-1111-4111-8111-111111111111', name: 'Samira', displayName: 'Samira', email: 'samira@example.test', role: 'USER', createdAt: '2026-12-01T10:00:00.000Z' };

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe('Marketplace web journeys', () => {
  it.each([
    ['/annonces/nouvelle', '/annonces/nouvelle'],
    ['//outside.example/path', '/catalogue'],
    ['https://outside.example/path', '/catalogue'],
    ['\\\\outside.example\\path', '/catalogue'],
  ])('restores only safe internal auth destinations (%s)', async (from, expected) => {
    const onLogin = vi.fn();
    render(<MemoryRouter initialEntries={[{ pathname: '/connexion', state: { from } }]}><Routes><Route path="/connexion" element={<Auth register={false} demo onLogin={onLogin} />} /><Route path="*" element={<CurrentPath />} /></Routes></MemoryRouter>);
    await userEvent.type(screen.getByRole('textbox', { name: 'Adresse e-mail' }), 'test@example.test');
    await userEvent.type(screen.getByLabelText('Mot de passe'), 'fictitious-test-password');
    await userEvent.click(screen.getByRole('button', { name: /Se connecter/ }));
    await waitFor(() => expect(screen.getByText(`Destination: ${expected}`)).toBeInTheDocument());
    expect(onLogin).toHaveBeenCalledOnce();
  });

  it('explains the minimum length instead of simulating a successful login for a short password', async () => {
    const onLogin = vi.fn();
    render(<MemoryRouter><Auth register={false} demo onLogin={onLogin} /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Adresse e-mail'), { target: { value: 'test@example.test' } });
    fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'abcd1234' } });
    fireEvent.click(screen.getByRole('button', { name: /Se connecter/ }));
    expect(screen.getByRole('alert')).toHaveTextContent('12 caractères minimum');
    expect(screen.getByLabelText('Mot de passe')).toHaveAttribute('aria-invalid', 'true');
    expect(onLogin).not.toHaveBeenCalled();
  });

  it('shows auth validation without calling login for invalid input', async () => {
    const onLogin = vi.fn();
    render(<MemoryRouter><Auth register={false} demo onLogin={onLogin} /></MemoryRouter>);
    await userEvent.type(screen.getByRole('textbox', { name: 'Adresse e-mail' }), 'not-an-email');
    await userEvent.type(screen.getByLabelText('Mot de passe'), 'password');
    await userEvent.click(screen.getByRole('button', { name: /Se connecter/ }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(onLogin).not.toHaveBeenCalled();
  });

  it('keeps search context when returning from a listing', async () => {
    const user = userEvent.setup();
    mount('/');
    await user.type(screen.getByLabelText('Rechercher sur RetroMarket'), 'vélo{Enter}');
    expect(screen.getByLabelText('Rechercher une annonce')).toHaveValue('vélo');
    await user.click(screen.getByText('Vélo de ville'));
    await user.click(screen.getByRole('link', { name: /Retour au catalogue/ }));
    expect(screen.getByLabelText('Rechercher une annonce')).toHaveValue('vélo');
    expect(screen.queryByText('Chaise en bois vintage')).not.toBeInTheDocument();
  });

  it('keeps both password fields independent and starts with masked values', async () => {
    const user = userEvent.setup();
    mount('/inscription');
    const password = screen.getByLabelText('Mot de passe');
    const confirmation = screen.getByLabelText('Confirmer le mot de passe');
    await user.type(password, 'abcd1234');
    expect(password).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Afficher le mot de passe' }));
    expect(password).toHaveValue('abcd1234');
    expect(password).toHaveAttribute('type', 'text');
    expect(confirmation).toHaveAttribute('type', 'password');
    expect(screen.getByText(/8 caractères sur les 12 requis/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Masquer le mot de passe' }));
    expect(password).toHaveAttribute('type', 'password');
  });

  it('keeps the dedicated assistant free of a second floating launcher', () => {
    mount('/assistant');
    expect(screen.queryByRole('button', { name: 'Ouvrir l’assistant' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Envoyer' })).toHaveLength(1);
  });

  it('opens the assistant as a floating widget', async () => {
    const user = userEvent.setup(); mount('/catalogue');
    const toggle = screen.getByRole('button', { name: 'Ouvrir l’assistant' });
    expect(screen.queryByRole('dialog', { name: 'Assistant RetroMarket' })).not.toBeInTheDocument();
    await user.click(toggle);
    expect(screen.getByRole('dialog', { name: 'Assistant RetroMarket' })).toBeInTheDocument();
    await user.click(document.querySelector('.assistant-widget-close') as HTMLButtonElement);
    expect(screen.queryByRole('dialog', { name: 'Assistant RetroMarket' })).not.toBeInTheDocument();
  });

  it('shows local product listings and filters them by a bounded search query', async () => {
    const user = userEvent.setup(); mount('/catalogue');
    expect(screen.getByText('Appareil photo argentique')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Rechercher une annonce' }), 'vélo');
    await waitFor(() => expect(screen.getByText(/1 annonce · Démonstration locale/)).toBeInTheDocument());
    expect(screen.getByText('Vélo de ville')).toBeInTheDocument();
    expect(screen.queryByText('Chaise en bois vintage')).not.toBeInTheDocument();
    await user.click(screen.getByText('Vélo de ville'));
    expect(screen.getByRole('heading', { name: 'Vélo de ville' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Contacter le vendeur/ }));
    expect(screen.getByRole('heading', { name: /Se connecter/ })).toBeInTheDocument();
  });

  it('renders submitted user content as text, never as active markup', async () => {
    mount('/assistant');
    const input = screen.getByRole('textbox', { name: 'Que recherchez-vous ?' });
    fireEvent.change(input, { target: { value: '<img src=x onerror=alert(1)>' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(document.querySelector('img[src="x"]')).toBeNull();
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Que recherchez-vous ?' })).toHaveValue(''));
    await new Promise((resolve) => window.setTimeout(resolve, 500));
    fireEvent.change(input, { target: { value: 'vélo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    await waitFor(() => expect(screen.getByText('Voici quelques annonces qui pourraient vous plaire :')).toBeInTheDocument());
  });

  it('requires a matching confirmation and then keeps the demo account in memory', async () => {
    const user = userEvent.setup(); mount('/inscription');
    await user.type(screen.getByLabelText('Nom public'), 'Samira');
    await user.type(screen.getByLabelText('Adresse e-mail'), 'samira@example.test');
    await user.type(screen.getByLabelText('Mot de passe'), 'LongEnoughPass1');
    await user.type(screen.getByLabelText('Confirmer le mot de passe'), 'OtherLongPass2');
    await user.click(screen.getByRole('button', { name: /Créer mon compte/ }));
    expect(screen.getByRole('alert')).toHaveTextContent('Les mots de passe ne correspondent pas.');
    fireEvent.change(screen.getByLabelText('Confirmer le mot de passe'), { target: { value: 'LongEnoughPass1' } });
    await user.click(screen.getByRole('button', { name: /Créer mon compte/ }));
    await waitFor(() => expect(screen.getByRole('link', { name: 'Mon profil' })).toBeInTheDocument());
    expect(sessionStorage.getItem('marketplace-demo-user')).toBeNull();
    await user.click(screen.getByRole('link', { name: 'Mon profil' }));
    await user.click(screen.getByRole('button', { name: 'Modifier mon nom public' }));
    await user.clear(screen.getByLabelText('Nom public'));
    await user.type(screen.getByLabelText('Nom public'), 'Samira Renommee');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(screen.getByRole('heading', { name: 'Bonjour, Samira Renommee.' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: /Nouvelle annonce/ }));
    expect(screen.getByRole('heading', { name: 'Déposer une annonce' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Titre'), 'Lampe de bureau');
    await user.type(screen.getByLabelText('Description'), 'Une lampe en excellent état.');
    await user.selectOptions(screen.getByLabelText('Catégorie'), 'Maison');
    await user.type(screen.getByLabelText('Prix (MAD)'), '250');
    await user.click(screen.getByRole('button', { name: /Publier l’annonce/ }));
    await waitFor(() => expect(screen.getByText('Lampe de bureau')).toBeInTheDocument());
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(screen.getByRole('button', { name: 'Supprimer' }));
    expect(screen.queryByText('Lampe de bureau')).not.toBeInTheDocument();
    confirm.mockRestore();
    await user.click(screen.getByRole('link', { name: 'Messages' }));
    expect(screen.getByRole('heading', { name: /Vos conversations/ })).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Votre message' }), 'Bonjour depuis le test');
    await user.click(screen.getByRole('button', { name: 'Envoyer' }));
    expect(screen.getByText('Bonjour depuis le test')).toBeInTheDocument();
  }, 10000);

  it('guides a newly registered account to login if automatic login fails', async () => {
    const registration = vi.spyOn(api, 'register').mockResolvedValue(demoUser);
    const login = vi.spyOn(api, 'login').mockRejectedValue(new Error('temporary login failure'));
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={[{ pathname: '/inscription', state: { from: '/annonces/nouvelle' } }]}><Routes>
      <Route path="/inscription" element={<Auth register demo={false} onLogin={vi.fn()} />} />
      <Route path="/connexion" element={<Auth register={false} demo={false} onLogin={vi.fn()} />} />
    </Routes></MemoryRouter>);
    await user.type(screen.getByLabelText('Nom public'), 'Samira');
    await user.type(screen.getByLabelText('Adresse e-mail'), 'samira@example.test');
    await user.type(screen.getByLabelText('Mot de passe'), 'LongEnoughPass1');
    await user.type(screen.getByLabelText('Confirmer le mot de passe'), 'LongEnoughPass1');
    await user.click(screen.getByRole('button', { name: /compte/i }));
    expect(await screen.findByRole('status')).toHaveTextContent(/Votre compte a/);
    expect(screen.getByRole('button', { name: /Se connecter/ })).toBeInTheDocument();
    expect(registration).toHaveBeenCalledOnce();
    expect(login).toHaveBeenCalledOnce();
    registration.mockRestore();
    login.mockRestore();
  });

  it('returns login to a protected internal destination after authentication', async () => {
    const login = vi.spyOn(api, 'login').mockResolvedValue(demoUser);
    const onLogin = vi.fn();
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={[{ pathname: '/connexion', state: { from: '/annonces/nouvelle?draft=1' } }]}><Routes>
      <Route path="/connexion" element={<Auth register={false} demo={false} onLogin={onLogin} />} />
      <Route path="/annonces/nouvelle" element={<h1>Nouvelle annonce prot?g?e</h1>} />
    </Routes></MemoryRouter>);
    await user.type(screen.getByLabelText('Adresse e-mail'), 'user@example.test');
    await user.type(screen.getByLabelText('Mot de passe'), 'LongEnoughPass1');
    await user.click(screen.getByRole('button', { name: /Se connecter/ }));
    expect(await screen.findByRole('heading', { name: 'Nouvelle annonce prot?g?e' })).toBeInTheDocument();
    expect(login).toHaveBeenCalledOnce();
    login.mockRestore();
  });

  it('rejects an external login return destination', async () => {
    const login = vi.spyOn(api, 'login').mockResolvedValue(demoUser);
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={[{ pathname: '/connexion', state: { from: '//outside.example/path' } }]}><Routes>
      <Route path="/connexion" element={<Auth register={false} demo={false} onLogin={vi.fn()} />} />
      <Route path="/catalogue" element={<h1>Catalogue s?r</h1>} />
    </Routes></MemoryRouter>);
    await user.type(screen.getByLabelText('Adresse e-mail'), 'user@example.test');
    await user.type(screen.getByLabelText('Mot de passe'), 'LongEnoughPass1');
    await user.click(screen.getByRole('button', { name: /Se connecter/ }));
    expect(await screen.findByRole('heading', { name: 'Catalogue s?r' })).toBeInTheDocument();
    login.mockRestore();
  });

  it('supports the local login journey', async () => {
    const user = userEvent.setup(); mount('/connexion');
    await user.type(screen.getByLabelText('Adresse e-mail'), 'login@example.test');
    await user.type(screen.getByLabelText('Mot de passe'), 'LongEnoughPass1');
    await user.click(screen.getByRole('button', { name: /Se connecter/ }));
    await waitFor(() => expect(screen.getByRole('link', { name: 'Mon profil' })).toBeInTheDocument());
  });

  it('covers the live catalogue and server authentication branches', async () => {
    const user = userEvent.setup();
    const categoryId = '55555555-5555-4555-8555-555555555555';
    const product = {
      id: '66666666-6666-4666-8666-666666666666', title: 'Vélo API', description: 'Vélo de test', price: '1250.00', currency: 'MAD' as const,
      categoryId, seller: { id: '77777777-7777-4777-8777-777777777777', displayName: 'Salma' }, images: [],
      createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
    };
    const page = { items: [product], nextCursor: 'next-page' };
    const products = vi.spyOn(api, 'products').mockResolvedValue(page);
    render(<MemoryRouter><Catalog products={[]} demo={false} categories={[{ id: categoryId, label: 'Sport' }]} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText('Vélo API')).toBeInTheDocument());
    await user.selectOptions(screen.getByRole('combobox', { name: 'Trier par' }), 'price-up');
    await user.click(screen.getByRole('button', { name: 'Sport' }));
    await waitFor(() => expect(screen.getByText('Vélo API')).toBeInTheDocument());
    expect(products).toHaveBeenCalled();
    products.mockRestore();
    cleanup();

    const login = vi.spyOn(api, 'login').mockResolvedValue(demoUser);
    const onLogin = vi.fn();
    render(<MemoryRouter><Auth register={false} demo={false} onLogin={onLogin} /></MemoryRouter>);
    await user.type(screen.getByLabelText('Adresse e-mail'), 'server@example.test');
    await user.type(screen.getByLabelText('Mot de passe'), 'LongEnoughPass1');
    await user.click(screen.getByRole('button', { name: /Se connecter/ }));
    await waitFor(() => expect(onLogin).toHaveBeenCalledWith(demoUser));
    expect(login).toHaveBeenCalled();
    login.mockRestore();
  });

  it('renders the live messaging shell when no conversation is available', async () => {
    const conversations = vi.spyOn(api, 'conversations').mockResolvedValue({ items: [], nextCursor: null });
    render(<MemoryRouter><LiveMessages user={demoUser} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText('Aucune conversation pour le moment. Ouvrez une annonce pour contacter son vendeur.')).toBeInTheDocument());
    expect(conversations).toHaveBeenCalled();
    conversations.mockRestore();
  });

  it('renders a selected live conversation and its paging controls', async () => {
    const conversationId = '22222222-2222-4222-8222-222222222222';
    const sellerId = '33333333-3333-4333-8333-333333333333';
    const conversations = vi.spyOn(api, 'conversations').mockResolvedValue({ items: [{
      id: conversationId, productId: '44444444-4444-4444-8444-444444444444', buyer: demoUser, seller: { id: sellerId, displayName: 'Omar' },
      lastMessageSeq: 0, lastMessage: null, createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
    }], nextCursor: 'conversation-cursor' });
    const messages = vi.spyOn(api, 'messages').mockResolvedValue({ items: [], nextCursor: 'history-cursor' });
    const me = vi.spyOn(api, 'me').mockResolvedValue(demoUser);
    render(<MemoryRouter initialEntries={[`/messages?conversation=${conversationId}`]}><LiveMessages user={demoUser} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Reprendre la connexion' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Omar/ })).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Afficher plus' }));
    await userEvent.setup().click(screen.getByRole('button', { name: 'Charger la suite' }));
    expect(conversations).toHaveBeenCalled();
    expect(messages).toHaveBeenCalled();
    expect(me).toHaveBeenCalled();
    conversations.mockRestore();
    messages.mockRestore();
    me.mockRestore();
  });

  // Restored UI regression cases from the saved Web work.
  it('opens the responsive navigation, follows a link and closes the menu', async () => {
    const user = userEvent.setup();
    mount('/');
    const toggle = screen.getByRole('button', { name: 'Ouvrir la navigation principale' });
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('navigation', { name: 'Navigation principale' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Explorer' }));
    expect(await screen.findByRole('heading', { name: /Le catalogue/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ouvrir la navigation principale' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('link', { name: 'Explorer' })).toHaveAttribute('aria-current', 'page');
  });

  it('closes the responsive navigation with Escape and restores focus', async () => {
    const user = userEvent.setup();
    mount('/');
    const toggle = screen.getByRole('button', { name: 'Ouvrir la navigation principale' });
    await user.click(toggle);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveFocus();
  });

  it('closes the responsive navigation when the backdrop is selected', async () => {
    const user = userEvent.setup();
    mount('/');
    await user.click(screen.getByRole('button', { name: 'Ouvrir la navigation principale' }));
    await user.click(screen.getByRole('button', { name: 'Fermer le menu de navigation' }));
    expect(screen.getByRole('button', { name: 'Ouvrir la navigation principale' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('uses accessible local photos only for the illustrative demo listings', () => {
    mount('/catalogue');
    const photo = screen.getByRole('img', { name: /Appareils photo anciens.*visuel de démonstration/ });
    expect(photo).toHaveAttribute('src', '/images/camera.jpg');
    expect(screen.getAllByText('Photo de démonstration').length).toBeGreaterThan(0);
  });

  it('filters demo listings by category and price, then resets all catalogue filters', async () => {
    const user = userEvent.setup();
    mount('/catalogue?categorie=Sport&minPrice=1000');
    expect(await screen.findByText('Vélo de ville')).toBeInTheDocument();
    expect(screen.queryByText('Appareil photo argentique')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Réinitialiser les filtres/ }));
    expect(await screen.findByText('4 annonces · Démonstration locale')).toBeInTheDocument();
    expect(screen.getByText('Chaise en bois vintage')).toBeInTheDocument();
  });

  it('shows API catalogue errors without presenting them as empty results', async () => {
    const request = vi.spyOn(api, 'products').mockRejectedValue(new Error('API temporairement indisponible'));
    render(<MemoryRouter><Catalog products={[]} demo={false} categories={[]} /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('API temporairement indisponible');
    expect(screen.queryByText('Rien ne correspond à cette recherche.')).not.toBeInTheDocument();
    request.mockRestore();
  });

  it('renders the editorial homepage and working category entry points', () => {
    mount('/');
    expect(screen.getByRole('heading', { name: /Les objets changent.*de mains/i })).toBeInTheDocument();
    expect(document.querySelector('a.category-card')).toHaveAttribute('href', '/catalogue?categorie=%C3%89lectronique');
    expect(screen.getByRole('link', { name: /Explorer les annonces/ })).toHaveAttribute('href', '/catalogue');
  });

  it('renders a product detail with seller and contact action', () => {
    mount('/produit/p1');
    expect(screen.getByRole('heading', { name: 'Appareil photo argentique' })).toBeInTheDocument();
    expect(screen.getByText('Yasmine')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Contacter le vendeur/ })).toBeInTheDocument();
    expect(screen.getByAltText(/Appareils photo anciens/)).toBeInTheDocument();
  });

  it('recognizes its seller from the public API without enabling contact on its own listing', () => {
    const own: Product = { id: 'own-listing', title: 'Fictitious owned listing', description: 'Public text',
      price: '125.00', currency: 'MAD', category: 'Maison', seller: demoUser.displayName, sellerId: demoUser.id, active: true };
    render(<MemoryRouter initialEntries={['/produit/own-listing']}><Routes><Route path="/produit/:id"
      element={<Detail products={[own]} user={demoUser} demo={false} categories={[]} />} /></Routes></MemoryRouter>);
    expect(screen.queryByRole('button', { name: /Contacter le vendeur/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Modifier mon annonce' })).toHaveAttribute('href', '/annonces/own-listing/modifier');
  });

  it('loads a live product detail from the API instead of falling back to demo listings', async () => {
    const categoryId = '55555555-5555-4555-8555-555555555555';
    const productId = '66666666-6666-4666-8666-666666666666';
    const product = {
      id: productId, title: 'Produit réel API', description: 'Détail chargé depuis le serveur', price: '1250.00', currency: 'MAD' as const,
      categoryId, seller: { id: '77777777-7777-4777-8777-777777777777', displayName: 'Salma' }, images: [],
      createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
    };
    const request = vi.spyOn(api, 'product').mockResolvedValue(product);
    render(<MemoryRouter initialEntries={[`/produit/${productId}`]}><Routes><Route path="/produit/:id" element={<Detail products={[]} user={null} demo={false} categories={[{ id: categoryId, label: 'Sport' }]} />} /></Routes></MemoryRouter>);
    expect(screen.getByRole('status')).toHaveTextContent('Chargement de l’annonce');
    expect(await screen.findByRole('heading', { name: 'Produit réel API' })).toBeInTheDocument();
    expect(screen.getByText('Salma')).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith(productId, expect.any(AbortSignal));
    expect(screen.queryByText('Appareil photo argentique')).not.toBeInTheDocument();
    request.mockRestore();
  });

  it('uses API categories for homepage links in live mode', () => {
    const categories = [{ id: '55555555-5555-4555-8555-555555555555', label: 'Artisanat' }];
    render(<MemoryRouter><Home products={[]} status="ready" categories={categories} demo={false} onRetry={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole('link', { name: /Artisanat/ })).toHaveAttribute('href', '/catalogue?categorie=Artisanat');
    expect(screen.queryByRole('link', { name: /Maison/ })).not.toBeInTheDocument();
  });

  it('offers a retry control when homepage catalogue loading fails', () => {
    const retry = vi.fn();
    render(<MemoryRouter><Home products={[]} status="error" categories={[]} demo={false} onRetry={retry} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('exposes a paginated profile listing action only when another page exists', async () => {
    const loadMore = vi.fn().mockResolvedValue(undefined);
    render(<MemoryRouter><Profile user={demoUser} products={[]} listingsStatus="ready" listingsCursor="next-cursor" onRetryListings={vi.fn()} onLoadMoreListings={loadMore} onRename={vi.fn()} onLogout={vi.fn()} onRemove={vi.fn()} /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: 'Charger plus d’annonces' }));
    expect(loadMore).toHaveBeenCalledOnce();
  });

  it('keeps profile listing failures distinct from an empty account and offers retry', () => {
    const retry = vi.fn();
    render(<MemoryRouter><Profile user={demoUser} products={[]} listingsStatus="error" listingsCursor={null} onRetryListings={retry} onLoadMoreListings={vi.fn()} onRename={vi.fn()} onLogout={vi.fn()} onRemove={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole('alert')).toHaveTextContent('Vos annonces sont momentanément indisponibles.');
    expect(screen.queryByText('Votre prochaine annonce commence ici')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('shows a failed listing removal in the profile and keeps the listing visible', async () => {
    const product: Product = { id: 'listing-1', title: 'Lampe', description: 'Lampe de bureau', price: '250.00', currency: 'MAD', category: 'Maison', seller: demoUser.name, ownerId: demoUser.id, active: true };
    const remove = vi.fn().mockRejectedValue(new Error('Suppression refusée.'));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<MemoryRouter><Profile user={demoUser} products={[product]} listingsStatus="ready" listingsCursor={null} onRetryListings={vi.fn()} onLoadMoreListings={vi.fn()} onRename={vi.fn()} onLogout={vi.fn()} onRemove={remove} /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Suppression refusée.');
    expect(screen.getByText('Lampe')).toBeInTheDocument();
    expect(remove).toHaveBeenCalledWith(product.id);
    confirm.mockRestore();
    remove.mockRestore();
  });

  it('keeps the profile available and reports a failed logout', async () => {
    const logout = vi.fn().mockRejectedValue(new Error('Session non terminée.'));
    render(<MemoryRouter><Profile user={demoUser} products={[]} listingsStatus="ready" listingsCursor={null} onRetryListings={vi.fn()} onLoadMoreListings={vi.fn()} onRename={vi.fn()} onLogout={logout} onRemove={vi.fn()} /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: 'Se déconnecter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Session non terminée.');
    expect(screen.getByRole('heading', { name: 'Bonjour, Samira.' })).toBeInTheDocument();
    logout.mockRestore();
  });

  it('describes the unavailable photo when a product image fails to load', () => {
    render(<ProductArtwork image={{ src: '/images/missing-product.jpg', alt: 'Photo du produit' }} />);
    fireEvent.error(screen.getByRole('img', { name: 'Photo du produit' }));
    expect(screen.queryByRole('img', { name: 'Photo du produit' })).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Photo indisponible' })).toBeVisible();
  });

  it('rejects invalid listing data before calling the save callback', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(<MemoryRouter><ProductForm user={demoUser} categories={[{ id: '55555555-5555-4555-8555-555555555555', label: 'Maison' }]} demo={false} onSave={save} /></MemoryRouter>);
    await userEvent.type(screen.getByLabelText('Titre'), 'Lampe');
    await userEvent.type(screen.getByLabelText('Description'), 'Lampe ancienne.');
    await userEvent.selectOptions(screen.getByLabelText('Catégorie'), 'Maison');
    await userEvent.type(screen.getByLabelText('Prix (MAD)'), '12.345');
    await userEvent.click(screen.getByRole('button', { name: /Publier l’annonce/ }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
    save.mockRestore();
  });

  it('shows listing save failures and stays on the form', async () => {
    const save = vi.fn().mockRejectedValue(new Error('Conflit de version.'));
    render(<MemoryRouter><ProductForm user={demoUser} categories={[{ id: '55555555-5555-4555-8555-555555555555', label: 'Maison' }]} demo={false} onSave={save} /></MemoryRouter>);
    await userEvent.type(screen.getByLabelText('Titre'), 'Lampe');
    await userEvent.type(screen.getByLabelText('Description'), 'Lampe ancienne.');
    await userEvent.selectOptions(screen.getByLabelText('Catégorie'), 'Maison');
    await userEvent.type(screen.getByLabelText('Prix (MAD)'), '12.34');
    await userEvent.click(screen.getByRole('button', { name: /Publier l’annonce/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Conflit de version.');
    expect(screen.getByRole('heading', { name: 'Déposer une annonce' })).toBeInTheDocument();
    expect(save).toHaveBeenCalledOnce();
    save.mockRestore();
  });

  it('never calls the assistant API when the live assistant has no session', async () => {
    const assistant = vi.spyOn(api, 'assistant');
    render(<MemoryRouter><Assistant products={[]} demo={false} categories={[]} user={null} /></MemoryRouter>);
    await userEvent.type(screen.getByRole('textbox', { name: 'Que recherchez-vous ?' }), 'une chaise');
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    expect(await screen.findByText('Connectez-vous pour utiliser l’assistant.')).toBeInTheDocument();
    expect(assistant).not.toHaveBeenCalled();
    assistant.mockRestore();
  });

  it('shows assistant loading and API errors accessibly without exposing response HTML', async () => {
    let finish!: (value: Awaited<ReturnType<typeof api.assistant>>) => void;
    const assistant = vi.spyOn(api, 'assistant').mockReturnValueOnce(new Promise((resolve) => { finish = resolve; })).mockRejectedValueOnce(new Error('Service indisponible.'));
    const account = { ...demoUser };
    render(<MemoryRouter><Assistant products={[]} demo={false} categories={[]} user={account} /></MemoryRouter>);
    await userEvent.type(screen.getByRole('textbox', { name: 'Que recherchez-vous ?' }), 'livres');
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    expect(screen.getByRole('status')).toHaveTextContent('Je cherche');
    expect(screen.getByRole('button', { name: 'Envoyer' })).toBeDisabled();
    finish({ reply: '<img src=x onerror=alert(1)>', products: [], requestId: 'safe-ref-1', mode: 'mock' });
    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(document.querySelector('img[src="x"]')).toBeNull();
    await userEvent.type(screen.getByRole('textbox', { name: 'Que recherchez-vous ?' }), 'table');
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    expect(await screen.findByText('Service indisponible.')).toBeInTheDocument();
    assistant.mockRestore();
  });

});
