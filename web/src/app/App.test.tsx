import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import App from './App';

function mount(path = '/') { return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>); }

describe('Marketplace web journeys', () => {
  it('shows local product listings and filters them by a bounded search query', async () => {
    const user = userEvent.setup(); mount('/catalogue');
    expect(screen.getByText('Appareil photo argentique')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Rechercher une annonce' }), 'vélo');
    await waitFor(() => expect(screen.getByText(/1 annonce · Démonstration locale/)).toBeInTheDocument());
    expect(screen.getByText('Vélo de ville')).toBeInTheDocument();
    expect(screen.queryByText('Chaise en bois vintage')).not.toBeInTheDocument();
  });

  it('renders submitted user content as text, never as active markup', async () => {
    const user = userEvent.setup(); mount('/assistant');
    await user.type(screen.getByRole('textbox', { name: 'Que recherchez-vous ?' }), '<img src=x onerror=alert(1)>');
    await user.click(screen.getByRole('button', { name: 'Envoyer' }));
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(document.querySelector('img[src="x"]')).toBeNull();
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
  });
});
