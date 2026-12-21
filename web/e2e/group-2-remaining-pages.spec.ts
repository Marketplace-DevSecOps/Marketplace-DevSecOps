import { expect, test, type Page } from '@playwright/test';
import { access, mkdir } from 'node:fs/promises';
import path from 'node:path';

const captureDir = path.resolve('captures/group-2');

async function captureUnique(page: Page, baseName: string) {
  await mkdir(captureDir, { recursive: true });
  let target = path.join(captureDir, `${baseName}.png`);
  let suffix = 1;
  while (true) {
    try {
      await access(target);
      target = path.join(captureDir, `${baseName}-${suffix++}.png`);
    } catch {
      break;
    }
  }
  await page.screenshot({ path: target, fullPage: false });
}

async function waitForCatalogSettled(page: Page) {
  await expect(page.locator('.catalog-results')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
}

test('remaining public pages, protected routes and favicon are read-only and usable', async ({ page, request }) => {
  const unsafeRequests: string[] = [];
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  let faviconStatus = 0;
  page.on('request', (req) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method())) unsafeRequests.push(`${req.method()} ${req.url()}`);
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('response', (response) => {
    if (new URL(response.url()).pathname === '/favicon.svg') faviconStatus = response.status();
  });

  const icoResponse = await request.get('http://localhost:5173/favicon.ico');
  expect(icoResponse.status()).toBe(200);
  const listResponse = await request.get('http://localhost:3000/api/v1/products?limit=1');
  expect(listResponse.status()).toBe(200);
  const productPage = await listResponse.json() as { items: Array<{ id: string; title: string }> };
  expect(productPage.items.length).toBeGreaterThan(0);
  const product = productPage.items[0];

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect.poll(() => faviconStatus).toBe(200);
  await expect(page.locator('main h1')).toBeVisible();
  expect(consoleErrors).toEqual([]);

  await page.goto(`/produit/${product.id}`);
  await expect(page.locator('.detail-info h1')).toHaveText(product.title);
  await captureUnique(page, 'detail-1280x800');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.locator('.detail-info h1')).toHaveText(product.title);
  await captureUnique(page, 'detail-390x844');

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/connexion');
  await expect(page.locator('.auth-card h1')).toBeVisible();
  await expect(page.getByLabel('Adresse e-mail')).toBeVisible();
  await expect(page.getByLabel('Mot de passe', { exact: true })).toBeVisible();
  await captureUnique(page, 'auth-login-1280x800');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/inscription');
  await expect(page.locator('.auth-card h1')).toBeVisible();
  await expect(page.getByLabel('Nom public')).toBeVisible();
  await expect(page.getByLabel('Confirmer le mot de passe')).toBeVisible();
  await captureUnique(page, 'auth-register-390x844');

  for (const [pathName, fileName] of [
    ['/profil', 'profile-unauthenticated-redirect'],
    ['/annonces/nouvelle', 'listings-unauthenticated-redirect'],
    ['/messages', 'messages-unauthenticated-redirect'],
  ]) {
    await page.goto(pathName);
    await expect(page).toHaveURL(/\/connexion$/);
    await expect(page.getByLabel('Adresse e-mail')).toBeVisible();
    await captureUnique(page, `${fileName}-390x844`);
  }

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/assistant');
  await expect(page.locator('main h1')).toBeVisible();
  await expect(page.getByText(/Je peux vous aider à trouver une belle pièce/)).toBeVisible();
  await expect(page.getByLabel('Que recherchez-vous ?')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Envoyer' })).toBeDisabled();
  await captureUnique(page, 'assistant-idle-1280x800');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByText(/Je peux vous aider à trouver une belle pièce/)).toBeVisible();
  await captureUnique(page, 'assistant-idle-390x844');

  expect(unsafeRequests, 'no state-changing requests were made').toEqual([]);
  expect(pageErrors, 'no uncaught page errors').toEqual([]);
  expect(consoleErrors, 'no console errors on validated pages').toEqual([]);
});

test('catalogue loading, empty, error and retry states are observable', async ({ page }) => {
  const unsafeRequests: string[] = [];
  page.on('request', (req) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method())) unsafeRequests.push(`${req.method()} ${req.url()}`);
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route('**/api/v1/products*', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('sort')) await new Promise((resolve) => setTimeout(resolve, 900));
    await route.continue();
  });
  await page.goto('/catalogue');
  await expect(page.locator('.catalog-results')).toHaveAttribute('aria-busy', 'true');
  await captureUnique(page, 'catalogue-loading-1280x800');
  await waitForCatalogSettled(page);

  await page.unrouteAll();
  await page.goto('/catalogue?q=__group2_no_matching_product_2026__');
  await expect(page.locator('.catalog-empty')).toBeVisible();
  await captureUnique(page, 'catalogue-empty-1280x800');

  let allowRetry = false;
  await page.route('**/api/v1/products*', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('sort') && !allowRetry) await route.abort('failed');
    else await route.continue();
  });
  await page.goto('/catalogue');
  const errorPanel = page.locator('.catalog-error');
  await expect(errorPanel).toBeVisible();
  await expect(errorPanel.getByRole('button', { name: /Réessayer/ })).toBeVisible();
  await captureUnique(page, 'catalogue-api-error-1280x800');
  allowRetry = true;
  await errorPanel.getByRole('button', { name: /Réessayer/ }).click();
  await waitForCatalogSettled(page);
  await expect(page.locator('.product-card').first()).toBeVisible();
  await captureUnique(page, 'catalogue-retry-recovered-1280x800');

  expect(unsafeRequests, 'catalogue state checks use GET only').toEqual([]);
});
