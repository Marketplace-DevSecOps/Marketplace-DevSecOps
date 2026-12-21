import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, Keyboard, type AppStateStatus, type KeyboardEventName, type KeyboardEvent } from 'react-native';
import { AccountForm } from '../features/auth/AccountForm';
import { CatalogueList } from '../features/catalogue/CatalogueList';
import { ProductDetail } from '../features/products/ProductDetail';
import { CurrentProfile } from '../features/profile/CurrentProfile';
import { ConversationsList } from '../features/conversations/ConversationsList';
import { SessionProvider } from '../features/auth/SessionProvider';
import { Screen } from '../components/Screen';
import { FormField } from '../components/FormField';
import { ActionButton } from '../components/ActionButton';
import { AppText } from '../components/AppText';
import { ApiError } from '../services/errors';
import { MOCK_PRODUCTS, MOCK_CATEGORY, MOCK_CONVERSATION } from '../services/mock/fixtures';
import { CLOCK, deferred, fixture, LOGIN_A, USER_A } from './helpers/sessionFixture';
import type { LoadProduct } from '../features/products/useProduct';
import type { LoadProducts } from '../features/catalogue/catalogueController';
import type { LoadConversations } from '../features/conversations/conversationsController';
import type { CurrentUserDto, Page, ProductDto } from '../schemas/api';
import { theme } from '../theme/theme';

const product = MOCK_PRODUCTS[0]!;
const categories = async () => ({ items: [MOCK_CATEGORY] });
function appState() {
  const handlers = new Set<(state: AppStateStatus) => void>();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    handlers.add(listener); return { remove: () => { handlers.delete(listener); } };
  });
  return { handlers, emit: async (state: AppStateStatus) => { await act(async () => { [...handlers].forEach(fn => fn(state)); }); } };
}
const kinds = ['catalogue', 'product', 'profile', 'conversations'] as const;
async function readScene(kind: typeof kinds[number], error: ApiError | Promise<unknown>) {
  const f = fixture(); await f.service.login(LOGIN_A);
  const payload = kind === 'catalogue' ? { items: [product], nextCursor: null } : kind === 'product' ? product
    : kind === 'profile' ? USER_A : { items: [MOCK_CONVERSATION], nextCursor: null };
  const load = jest.fn<Promise<unknown>, unknown[]>();
  if (error instanceof ApiError) load.mockRejectedValueOnce(error); else load.mockReturnValueOnce(error);
  load.mockResolvedValue(payload);
  const child = kind === 'catalogue' ? <CatalogueList load={load as LoadProducts} loadCategories={categories} source="mock" />
    : kind === 'product' ? <ProductDetail id={product.id} load={load as LoadProduct} loadCategories={categories} source="mock" />
    : kind === 'profile' ? <CurrentProfile users={{ getMe: load as () => Promise<CurrentUserDto>, updateMe: jest.fn() }} source="mock" />
    : <ConversationsList load={load as LoadConversations} source="mock" />;
  const view = await render(kind === 'product' || kind === 'catalogue' ? child : <SessionProvider service={f.service}>{child}</SessionProvider>);
  const label = kind === 'catalogue' ? 'Réessayer' : kind === 'product' ? 'Réessayer le produit' : kind === 'profile' ? 'Réessayer le profil' : 'Réessayer les conversations';
  return { f, load, view, retry: () => screen.getByRole('button', { name: label }) };
}
it.each(kinds.flatMap(kind => (['network', 'timeout'] as const).map(error => [kind, error] as const)))(
  '%s recovers explicitly from %s without retaining a blocked loading state', async (kind, error) => {
    const h = await readScene(kind, new ApiError(error)); expect(h.retry()).toBeEnabled();
    expect(h.load).toHaveBeenCalledTimes(1); await fireEvent.press(h.retry()); expect(h.load).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Chargement du profil…')).toBeNull();
  },
);
it.each(kinds)('%s honors a quota while editable and refreshes its countdown on foreground without an automatic replay', async kind => {
  let now = CLOCK; jest.spyOn(Date, 'now').mockImplementation(() => now); const life = appState();
  const h = await readScene(kind, new ApiError('rate_limited', { retryAt: CLOCK + 5000 }));
  expect(h.retry()).toBeDisabled(); await fireEvent.press(h.retry()); expect(h.load).toHaveBeenCalledTimes(1);
  now += 5001; await life.emit('active'); expect(h.retry()).toBeEnabled(); expect(h.load).toHaveBeenCalledTimes(1);
  await fireEvent.press(h.retry()); expect(h.load).toHaveBeenCalledTimes(2);
  await h.view.unmount(); expect(life.handlers.size).toBe(0);
});
it('pauses a slow catalogue read in background, ignores it on return and removes listeners on repeated unmount', async () => {
  const life = appState(); const old = deferred<Page<ProductDto>>();
  const load = jest.fn<ReturnType<LoadProducts>, Parameters<LoadProducts>>().mockReturnValueOnce(old.promise).mockResolvedValue({ items: [product], nextCursor: null });
  const view = await render(<CatalogueList load={load} loadCategories={categories} source="mock" />);
  expect(screen.getByText('Chargement du catalogue…')).toBeVisible(); const signal = load.mock.calls[0]![1]!.signal!;
  await life.emit('background'); expect(signal.aborted).toBe(true); await life.emit('active'); expect(load).toHaveBeenCalledTimes(2);
  await act(async () => { old.resolve({ items: [], nextCursor: null }); });
  expect(screen.getByRole('link', { name: new RegExp(product.title) })).toBeVisible();
  await view.unmount(); expect(life.handlers.size).toBe(0);
  const next = await render(<CatalogueList load={load} loadCategories={categories} source="mock" />); await next.unmount(); expect(life.handlers.size).toBe(0);
});
it('preserves a nonsensitive profile draft across background/foreground without replaying a mutation', async () => {
  const life = appState(); const f = fixture(); await f.service.login(LOGIN_A);
  const pending = deferred<CurrentUserDto>(); const users = { getMe: jest.fn(async () => USER_A), updateMe: jest.fn(() => pending.promise) };
  const view = await render(<SessionProvider service={f.service}><CurrentProfile users={users} source="mock" /></SessionProvider>);
  await fireEvent.press(screen.getByRole('button', { name: 'Modifier le nom public' }));
  await fireEvent.changeText(screen.getByLabelText('Nom public'), 'Brouillon à conserver');
  await fireEvent.press(screen.getByRole('button', { name: 'Enregistrer le nom public' }));
  await life.emit('background'); await life.emit('active'); expect(users.getMe).toHaveBeenCalledTimes(2); expect(users.updateMe).toHaveBeenCalledTimes(1);
  expect(screen.getByDisplayValue('Brouillon à conserver')).toBeVisible();
  await act(async () => pending.resolve({ ...USER_A, displayName: 'Ancienne réponse' }));
  expect(screen.queryByText('Nom public enregistré.')).toBeNull(); await view.unmount(); expect(life.handlers.size).toBe(0);
});
it.each(['login', 'register'] as const)('%s clears passwords on background and stays recoverable without automatic submission', async mode => {
  const life = appState(); const submit = jest.fn(async () => undefined);
  const view = await render(mode === 'login' ? <AccountForm mode="login" submit={submit} /> : <AccountForm mode="register" submit={submit} onSuccess={jest.fn()} />);
  await fireEvent.changeText(screen.getByLabelText('Adresse e-mail'), 'fictif@example.invalid');
  await fireEvent.changeText(screen.getByLabelText('Mot de passe'), 'Mot-fictif-123456');
  if (mode === 'register') await fireEvent.changeText(screen.getByLabelText('Confirmation du mot de passe'), 'Mot-fictif-123456');
  await life.emit('background'); await life.emit('active');
  expect(screen.getByLabelText('Mot de passe').props.value).toBe(''); expect(screen.getByLabelText('Adresse e-mail').props.value).toBe('fictif@example.invalid');
  expect(submit).not.toHaveBeenCalled(); await view.unmount(); expect(life.handlers.size).toBe(0);
});
it('keeps font scaling and labelled controls, provides a keyboard dismissal action and cleans keyboard listeners', async () => {
  const handlers = new Map<KeyboardEventName, (event: KeyboardEvent) => void>();
  const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
  jest.spyOn(Keyboard, 'addListener').mockImplementation((event, listener) => {
    handlers.set(event, listener); return { remove: () => { handlers.delete(event); } };
  });
  const view = await render(<Screen><AppText variant="title">Titre long accessible</AppText><FormField label="Champ accessible" /><ActionButton label="Action essentielle" /></Screen>);
  expect(screen.getByLabelText('Champ accessible')).toHaveProp('allowFontScaling', true);
  expect(screen.getByText('Titre long accessible')).toHaveProp('allowFontScaling', true);
  expect(screen.getByRole('button', { name: 'Action essentielle' })).toHaveStyle({ minHeight: 52 });
  await act(async () => { handlers.get('keyboardDidShow')?.({} as KeyboardEvent); });
  await fireEvent.press(screen.getByRole('button', { name: 'Fermer le clavier' })); expect(dismiss).toHaveBeenCalledTimes(1);
  await act(async () => { handlers.get('keyboardDidHide')?.({} as KeyboardEvent); });
  expect(screen.queryByRole('button', { name: 'Fermer le clavier' })).toBeNull(); await view.unmount(); expect(handlers.size).toBe(0);
});
function luminance(hex: string) {
  const values = hex.match(/[a-f0-9]{2}/gi)!.map(value => { const n = parseInt(value, 16) / 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; });
  return values[0]! * 0.2126 + values[1]! * 0.7152 + values[2]! * 0.0722;
}
const contrast = (a: string, b: string) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
it('keeps text contrast above 4.5 and field boundaries above 3 against their adjacent surfaces', () => {
  const c = theme.colors;
  for (const background of [c.background, c.surface]) for (const text of [c.text, c.muted, c.danger]) expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(c.onPrimary, c.primary)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(c.inputBorder, c.surface)).toBeGreaterThanOrEqual(3); expect(contrast(c.inputBorder, c.background)).toBeGreaterThanOrEqual(3);
});

it.each(kinds)('%s cancels a slow read in background and ignores its late response after a fresh foreground read', async kind => {
  const life = appState(); const old = deferred<unknown>(); const h = await readScene(kind, old.promise);
  expect(h.load).toHaveBeenCalledTimes(1);
  const options = h.load.mock.calls[0]![kind === 'profile' ? 0 : 1] as { signal: AbortSignal };
  await life.emit('background'); expect(options.signal.aborted).toBe(true);
  await life.emit('active'); expect(h.load).toHaveBeenCalledTimes(2);
  await act(async () => { old.resolve(kind === 'product' ? { ...product, title: 'Ancien résultat' } : kind === 'profile' ? { ...USER_A, displayName: 'Ancien résultat' } : { items: [], nextCursor: null }); });
  expect(screen.queryByText('Ancien résultat')).toBeNull(); expect(screen.queryByDisplayValue('Ancien résultat')).toBeNull();
  if (kind === 'catalogue') expect(screen.getByRole('link', { name: new RegExp(product.title) })).toBeVisible();
  if (kind === 'product') expect(screen.getByRole('header', { name: product.title })).toBeVisible();
  if (kind === 'profile') expect(screen.getByText(USER_A.displayName)).toBeVisible();
  if (kind === 'conversations') expect(screen.getByRole('link', { name: 'Conversation avec ' + MOCK_CONVERSATION.seller.displayName })).toBeVisible();
  await h.view.unmount(); expect(life.handlers.size).toBe(0);
});

it('does not carry a stale category quota into a different category service', async () => {
  const load = jest.fn<ReturnType<LoadProducts>, Parameters<LoadProducts>>().mockResolvedValue({ items: [], nextCursor: null });
  const first = jest.fn().mockRejectedValue(new ApiError('rate_limited', { retryAt: Date.now() + 60000 }));
  const second = jest.fn(categories);
  const view = await render(<CatalogueList load={load} loadCategories={first} source="mock" />);
  expect(screen.getByRole('button', { name: 'Réessayer les catégories' })).toBeDisabled();
  await view.rerender(<CatalogueList load={load} loadCategories={second} source="mock" />);
  expect(second).toHaveBeenCalledTimes(1); expect(screen.queryByText('Catégories indisponibles')).toBeNull();
});

it.each((['login', 'register'] as const).flatMap(mode => (['network', 'timeout'] as const).map(error => [mode, error] as const)))(
  '%s keeps a usable form after %s and only resubmits explicitly', async (mode, error) => {
    const submit = jest.fn().mockRejectedValueOnce(new ApiError(error)).mockResolvedValue(undefined); const success = jest.fn();
    await render(mode === 'login' ? <AccountForm mode="login" submit={submit} onSuccess={success} /> : <AccountForm mode="register" submit={submit} onSuccess={success} />);
    async function fill() {
      if (mode === 'register') await fireEvent.changeText(screen.getByLabelText('Nom public'), 'Compte fictif');
      await fireEvent.changeText(screen.getByLabelText('Adresse e-mail'), 'fictif@example.invalid');
      await fireEvent.changeText(screen.getByLabelText('Mot de passe'), 'Mot-fictif-123456');
      if (mode === 'register') await fireEvent.changeText(screen.getByLabelText('Confirmation du mot de passe'), 'Mot-fictif-123456');
    }
    const label = mode === 'login' ? 'Se connecter' : 'Créer mon compte';
    await fill(); await fireEvent.press(screen.getByRole('button', { name: label }));
    expect(submit).toHaveBeenCalledTimes(1); expect(success).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: label })).toBeEnabled(); expect(screen.getByLabelText('Mot de passe').props.value).toBe('');
    expect(screen.getByLabelText('Adresse e-mail').props.value).toBe('fictif@example.invalid');
    await fill(); await fireEvent.press(screen.getByRole('button', { name: label })); expect(submit).toHaveBeenCalledTimes(2); expect(success).toHaveBeenCalledTimes(1);
  },
);
it.each(['login', 'register'] as const)('%s updates a quota after background without resubmitting a password', async mode => {
  let now = CLOCK; jest.spyOn(Date, 'now').mockImplementation(() => now); const life = appState();
  const submit = jest.fn().mockRejectedValueOnce(new ApiError('rate_limited', { retryAt: CLOCK + 5000 }));
  await render(mode === 'login' ? <AccountForm mode="login" submit={submit} /> : <AccountForm mode="register" submit={submit} onSuccess={jest.fn()} />);
  if (mode === 'register') await fireEvent.changeText(screen.getByLabelText('Nom public'), 'Compte fictif');
  await fireEvent.changeText(screen.getByLabelText('Adresse e-mail'), 'fictif@example.invalid');
  await fireEvent.changeText(screen.getByLabelText('Mot de passe'), 'Mot-fictif-123456');
  if (mode === 'register') await fireEvent.changeText(screen.getByLabelText('Confirmation du mot de passe'), 'Mot-fictif-123456');
  const label = mode === 'login' ? 'Se connecter' : 'Créer mon compte'; await fireEvent.press(screen.getByRole('button', { name: label }));
  expect(screen.getByRole('button', { name: label })).toBeDisabled(); await life.emit('background'); now += 5001; await life.emit('active');
  expect(screen.getByRole('button', { name: label })).toBeEnabled(); expect(submit).toHaveBeenCalledTimes(1); expect(screen.getByLabelText('Mot de passe').props.value).toBe('');
});
