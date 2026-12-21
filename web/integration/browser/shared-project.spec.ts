import { randomUUID } from 'node:crypto';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { createServices } from '../../../mobile/src/services/serviceFactory';

// No persisted session state, screenshot, video, trace, response body or credential log.
const setting = (name: string) => { const value = process.env[name]; if (!value) throw new Error('Missing isolated test setting'); return value; };
const apiURL = setting('VITE_API_BASE_URL'), webURL = setting('TEAM_WEB_URL');
if (!['localhost', '127.0.0.1'].includes(new URL(apiURL).hostname)) throw new Error('A loopback test API is required');
const bare = createServices({ mode: 'real', baseURL: apiURL, timeoutMs: 10000 });
let mobile: ReturnType<typeof createServices>, refresh: string, page: Page, context: BrowserContext;
const conversation = setting('TEAM_TEST_CONVERSATION_ID'), productId = setting('TEAM_TEST_PRODUCT_ID');
const password = setting('TEAM_TEST_PASSWORD');
const mobileText = 'Fictitious mobile message for browser', webText = 'Fictitious browser reply';

test.describe.configure({ mode: 'serial' });
test.beforeAll(async ({ browser }) => {
  const login = await bare.auth.login({ email: setting('TEAM_TEST_A_EMAIL'), password });
  refresh = login.refreshToken;
  mobile = createServices({ mode: 'real', baseURL: apiURL, timeoutMs: 10000 }, { accessToken: () => login.accessToken });
  context = await browser.newContext({ baseURL: webURL }); page = await context.newPage();
});
test.afterAll(async () => {
  try { if (refresh) await bare.auth.logout({ refreshToken: refresh }); } finally { await context?.close(); }
});
async function loginAs(email: string) {
  await page.goto('/connexion');
  await page.getByLabel('Adresse e-mail', { exact: true }).fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill(password);
  await page.getByRole('button', { name: /Se connecter/ }).click();
  await expect(page.getByRole('link', { name: 'Mon profil', exact: true })).toBeVisible();
}
test('PROJECT-BROWSER-01 renders the real public catalogue and packaged visual assets', async () => {
  const product = await mobile.products.get(productId);
  await page.goto('/');
  await expect(page.locator('.demo-banner')).toHaveCount(0);
  await expect(page.locator('.product-card').filter({ hasText: product.title })).toBeVisible();
  await expect(page.locator('.hero-photo img')).toHaveAttribute('src', '/images/retro-studio.jpg');
  const visual = await page.request.get('/images/retro-studio.jpg');
  expect(visual.status()).toBe(200); expect(visual.headers()['content-type']).toContain('image/jpeg');
});
test('PROJECT-BROWSER-02 opens Web B with native secure cookies and restores it on reload', async () => {
  await loginAs(setting('TEAM_TEST_B_EMAIL'));
  // The API root is outside the cookie's /api/v1/auth path. Check the
  // isolated context by host, then assert the actual path and flags.
  const cookie = (await context.cookies()).find(item => item.name === 'mp_refresh' && item.domain === new URL(apiURL).hostname);
  // Assert only non-sensitive flags so even a failing assertion cannot log a token.
  expect(Boolean(cookie)).toBe(true); expect(cookie?.httpOnly).toBe(true); expect(cookie?.secure).toBe(true);
  expect(cookie?.sameSite).toBe('Strict'); expect(cookie?.path).toBe('/api/v1/auth');
  await page.reload();
  await expect(page.getByRole('link', { name: 'Mon profil', exact: true })).toBeVisible();
  await page.goto('/produit/' + productId);
  await expect(page.getByRole('link', { name: 'Modifier mon annonce' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Contacter le vendeur/ })).toHaveCount(0);
  await page.goto('/messages?conversation=' + conversation);
  await expect(page.locator('.simulation-tag')).toHaveText('En ligne');
});
test('PROJECT-BROWSER-03 exchanges canonical mobile and browser messages without duplicate display', async () => {
  const sent = await mobile.messages.send(conversation, { clientMessageId: randomUUID(), body: mobileText });
  await expect(page.getByText(mobileText, { exact: true })).toHaveCount(1);
  await page.getByLabel('Votre message', { exact: true }).fill(webText);
  await page.getByRole('button', { name: 'Envoyer', exact: true }).click();
  await expect(page.getByText(webText, { exact: true })).toHaveCount(1);
  await expect.poll(async () => (await mobile.messages.list(conversation, { afterSeq: sent.seq, limit: 100 })).items.some(item => item.body === webText && item.seq === sent.seq + 1)).toBe(true);
});
test('PROJECT-BROWSER-04 catches up missed messages after a real browser network cut', async () => {
  await context.setOffline(true);
  await expect(page.locator('.simulation-tag')).toHaveText('Hors ligne', { timeout: 15000 });
  const missed = [];
  for (let index = 0; index < 3; index++) missed.push(await mobile.messages.send(conversation, {
    clientMessageId: randomUUID(), body: `Fictitious browser recovery ${index}` }));
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Reprendre la connexion' }).click();
  await expect(page.locator('.simulation-tag')).toHaveText('En ligne');
  for (const message of missed) await expect(page.getByText(message.body, { exact: true })).toHaveCount(1);
  const canonical = (await mobile.messages.list(conversation, { afterSeq: 0, limit: 100 })).items;
  expect(await page.locator('.chat-messages .message p').allTextContents()).toEqual(canonical.map(message => message.body));
});
test('PROJECT-BROWSER-05 identifies the shared assistant provider as simulated', async () => {
  await page.goto('/assistant');
  await page.getByLabel('Que recherchez-vous ?', { exact: true }).fill('Bonjour');
  await page.locator('main').getByRole('button', { name: 'Envoyer', exact: true }).click();
  await expect(page.getByText('SIMULATION DU FOURNISSEUR IA', { exact: true })).toBeVisible();
});
test('PROJECT-BROWSER-06 clears B before C and prevents old private conversation access', async () => {
  await page.goto('/profil'); await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByRole('link', { name: 'Connexion', exact: true })).toBeVisible();
  await page.goto('/messages?conversation=' + conversation); await expect(page).toHaveURL(/\/connexion/);
  await loginAs(setting('TEAM_TEST_C_EMAIL'));
  await page.goto('/messages?conversation=' + conversation);
  await expect(page.getByText(/Aucune conversation pour le moment/)).toBeVisible();
  await expect(page.getByText(mobileText, { exact: true })).toHaveCount(0);
  await expect(page.getByText(webText, { exact: true })).toHaveCount(0);
  await page.goto('/profil'); await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByRole('link', { name: 'Connexion', exact: true })).toBeVisible();
});
test('PROJECT-BROWSER-07 validates registration, credential errors and profile restoration', async () => {
  const email = randomUUID() + '@example.test';
  const short = 'abcd1234';
  await page.goto('/connexion');
  await page.getByLabel('Adresse e-mail').fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill(short);
  await page.getByRole('button', { name: /Se connecter/ }).click();
  await expect(page.getByRole('alert')).toContainText('Adresse e-mail ou mot de passe incorrect');
  await page.goto('/inscription');
  await page.getByLabel('Nom public').fill('Compte de test');
  await page.getByLabel('Adresse e-mail').fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill(short);
  await page.getByLabel('Confirmer le mot de passe', { exact: true }).fill(short);
  await page.getByRole('button', { name: /Créer mon compte/ }).click();
  await expect(page.getByRole('alert')).toContainText('au moins 12 caractères');
  await page.getByLabel('Mot de passe', { exact: true }).fill(password);
  await page.getByLabel('Confirmer le mot de passe', { exact: true }).fill(password);
  await page.getByRole('button', { name: /Créer mon compte/ }).click();
  await page.getByRole('link', { name: 'Mon profil', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Se déconnecter' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Se déconnecter' })).toBeVisible();
  await expect(page).toHaveURL(/\/profil$/);
});
test('PROJECT-BROWSER-08 creates, edits, removes and checks a read-only archived listing', async () => {
  await page.goto('/annonces/nouvelle');
  await page.getByLabel('Titre').fill('Objet de test');
  await page.getByLabel('Description').fill('Article fictif pour les tests');
  await page.getByLabel('Catégorie').selectOption({ index: 1 });
  await page.getByLabel('Prix (MAD)').fill('12,50');
  await page.getByRole('button', { name: /Publier/ }).click();
  await page.getByRole('link', { name: 'Modifier', exact: true }).click();
  await page.getByLabel('Titre').fill('Objet mis à jour');
  await page.getByRole('button', { name: /Enregistrer les modifications/ }).click();
  await expect(page.getByText('Objet mis à jour')).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(page.getByText('Annonce supprimée.')).toBeVisible();
  await page.getByRole('link', { name: 'Retirées' }).click();
  await expect(page.getByText('Annonce retirée', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Modifier', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Supprimer', exact: true })).toHaveCount(0);
});
