import { access, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const evidenceDir = path.resolve('docs/security-evidence/screenshots');
const viewport = { width: 1440, height: 900 };

async function captureUnique(page: Page, filename: string) {
  await mkdir(evidenceDir, { recursive: true });
  const target = path.join(evidenceDir, filename);
  try {
    await access(target);
    throw new Error(`Refusing to overwrite existing security evidence: ${target}`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  await page.screenshot({ path: target, fullPage: false });
}

async function expectLiveMarketplace(page: Page) {
  await expect(page.locator('.demo-banner')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /RetroMarket/ }).first()).toBeVisible();
}

test('SEC_034 private profile route redirects to login without a session', async ({ page }) => {
  await page.setViewportSize(viewport);
  await page.goto('/profil');
  await expect(page).toHaveURL(/\/connexion$/);
  await expectLiveMarketplace(page);
  await expect(page.getByLabel('Adresse e-mail')).toBeVisible();
  await captureUnique(page, 'SEC_034_private_route_redirect.png');
});

test('SEC_035 invalid login form is rejected in the browser without a request', async ({ page }) => {
  const unsafeRequests: string[] = [];
  page.on('request', request => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) unsafeRequests.push(request.method());
  });
  await page.setViewportSize(viewport);
  await page.goto('/connexion');
  await expectLiveMarketplace(page);
  await page.getByLabel('Adresse e-mail').fill('not-an-email');
  await page.getByLabel('Mot de passe').fill('x');
  await page.getByRole('button', { name: /Se connecter/ }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  expect(unsafeRequests).toEqual([]);
  await captureUnique(page, 'SEC_035_auth_form_validation.png');
});

test('SEC_036 search input keeps an HTML-looking value inert', async ({ page }) => {
  const unsafeRequests: string[] = [];
  let dialogs = 0;
  page.on('request', request => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) unsafeRequests.push(request.method());
  });
  page.on('dialog', async dialog => { dialogs++; await dialog.dismiss(); });
  await page.setViewportSize(viewport);
  await page.goto('/catalogue');
  await expectLiveMarketplace(page);
  const payload = '<img src=x onerror=alert(1)>';
  const search = page.getByRole('textbox', { name: 'Rechercher une annonce' });
  await search.fill(payload);
  await expect(search).toHaveValue(payload);
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(dialogs).toBe(0);
  expect(unsafeRequests).toEqual([]);
  await captureUnique(page, 'SEC_036_xss_search_input.png');
});

test('SEC_037 real unknown-product API 404 is shown without server details', async ({ page }) => {
  const id = '00000000-0000-4000-8000-000000000000';
  await page.setViewportSize(viewport);
  const responsePromise = page.waitForResponse(response =>
    new URL(response.url()).pathname.endsWith(`/api/v1/products/${id}`));
  await page.goto(`/produit/${id}`);
  const response = await responsePromise;
  expect(response.status()).toBe(404);
  await expectLiveMarketplace(page);
  const visibleError = page.getByRole('alert');
  await expect(visibleError).toBeVisible();
  await expect(visibleError).not.toContainText(/stack|traceback|prisma|sql|exception|localhost:3000/i);
  await captureUnique(page, 'SEC_037_real_api_404_error.png');
});
