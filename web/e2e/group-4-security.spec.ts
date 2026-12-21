import { expect, test, type Page } from '@playwright/test';
import { access, mkdir } from 'node:fs/promises';
import path from 'node:path';

const captureDir = path.resolve(process.env.RETRO_CAPTURE_DIR || 'captures/security');

async function captureUnique(page: Page, filename: string) {
  await mkdir(captureDir, { recursive: true });
  const extension = path.extname(filename);
  const stem = path.basename(filename, extension);
  let candidate = path.join(captureDir, filename);
  let suffix = 1;
  while (true) {
    try {
      await access(candidate);
      candidate = path.join(captureDir, `${stem}-${suffix++}${extension}`);
    } catch {
      await page.screenshot({ path: candidate, fullPage: false });
      return candidate;
    }
  }
}

test('untrusted assistant text stays inert and protected routes redirect unauthenticated users', async ({ page }) => {
  const errors: string[] = [];
  const writes: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', (request) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) writes.push(`${request.method()} ${request.url()}`);
  });

  await page.goto('/assistant');
  const payload = '<img src=x onerror="window.__marketplaceXss=1"><svg onload="window.__marketplaceSvgXss=1"></svg><a href="javascript:window.__marketplaceUrlXss=1">lien</a>';
  await page.getByRole('textbox', { name: 'Que recherchez-vous ?' }).fill(payload);
  await page.getByRole('button', { name: 'Envoyer' }).click();
  await expect(page.getByText(payload, { exact: true })).toBeVisible();
  await expect(page.getByText(/Je n’ai pas trouvé de correspondance exacte/)).toBeVisible();
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  await expect(page.locator('svg[onload], a[href^="javascript:"]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as Window & { __marketplaceXss?: number }).__marketplaceXss)).toBeUndefined();
  expect(await page.evaluate(() => (window as Window & { __marketplaceSvgXss?: number }).__marketplaceSvgXss)).toBeUndefined();
  expect(await page.evaluate(() => (window as Window & { __marketplaceUrlXss?: number }).__marketplaceUrlXss)).toBeUndefined();
  await captureUnique(page, 'SEC_001_assistant-texte-inerte-1280x800.png');

  await page.goto('/profil');
  await expect(page).toHaveURL(/\/connexion$/);
  await expect(page.getByRole('heading', { name: /Se connecter/ })).toBeVisible();
  await captureUnique(page, 'SEC_002_profil-redirige-sans-session-1280x800.png');

  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('auth form rejects malformed email and keeps password entry masked without creating an account', async ({ page }) => {
  const writes: string[] = [];
  page.on('request', request => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) writes.push(request.method());
  });
  await page.goto('/connexion');
  await page.getByRole('textbox', { name: 'Adresse e-mail' }).fill('invalid-email');
  await page.getByLabel('Mot de passe', { exact: true }).fill('fictitious-test-password');
  await page.getByRole('button', { name: /Se connecter/ }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByLabel('Mot de passe', { exact: true })).toHaveAttribute('type', 'password');
  await captureUnique(page, 'SEC_003_auth-validation-invalide.png');
  expect(writes).toEqual([]);
});
