import { expect, test, type Page } from '@playwright/test';
import { access, mkdir } from 'node:fs/promises';
import path from 'node:path';

const captureDir = path.resolve('captures/group-3');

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

test('live public marketplace reads categories, products and details without writes', async ({ page }) => {
  const errors: string[] = [];
  const writes: string[] = [];
  const apiReads: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', (request) => {
    const url = request.url();
    if (url.includes('localhost:3000/api/v1')) {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) writes.push(`${request.method()} ${url}`);
      else apiReads.push(`${request.method()} ${new URL(url).pathname}`);
    }
  });

  await page.goto('/');
  await expect(page.locator('.demo-banner')).toHaveCount(0);
  await expect(page.locator('.category-card')).toHaveCount(3);
  await expect(page.locator('.product-card')).toHaveCount(2);
  await captureUnique(page, 'g3-live-api-home-1280x800.png');

  await page.goto('/catalogue');
  const firstTitle = (await page.locator('.product-details strong').first().textContent())?.trim();
  expect(firstTitle).toBeTruthy();
  await page.getByRole('textbox', { name: 'Rechercher une annonce' }).fill(firstTitle!);
  await expect(page.locator('.product-card')).toHaveCount(1);
  await expect(page.getByText(firstTitle!, { exact: true })).toBeVisible();
  await captureUnique(page, 'g3-live-api-catalogue-search-1280x800.png');

  const productPath = await page.locator('.product-card').first().getAttribute('href');
  expect(productPath).toMatch(/^\/produit\//);
  // Reload into a fresh React tree so the detail view must read its own API endpoint.
  await page.goto(productPath!);
  await expect(page.locator('.detail-info h1')).toHaveText(firstTitle!);
  await captureUnique(page, 'g3-live-api-product-detail-1280x800.png');

  expect(apiReads.some((request) => request.endsWith('/categories'))).toBe(true);
  expect(apiReads.some((request) => request.endsWith('/products'))).toBe(true);
  expect(apiReads.some((request) => /\/products\/[^/]+$/.test(request))).toBe(true);
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});
