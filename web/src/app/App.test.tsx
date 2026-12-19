import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App, { Auth, Catalog, LiveMessages } from './App';
import { api } from '../services/api';

function mount(path = '/') { return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>); }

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
    expect(screen.getByRole('heading', { name: /HEUREUX DE VOUS REVOIR|Le plaisir de/ })).toBeInTheDocument();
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
    await user.type(screen.getByLabelText('Prix (DH)'), '250');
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
      categoryId, seller: { id: '77777777-7777-4777-8777-777777777777', displayName: 'Salma' },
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
    expect(await screen.findByRole('heading', { name: /À la recherche de/ })).toBeInTheDocument();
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
    expect(screen.getByRole('heading', { name: /Les belles trouvailles.*seconde vie/i })).toBeInTheDocument();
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

});
