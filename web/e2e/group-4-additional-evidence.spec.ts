import { expect, test } from '@playwright/test';
import { access, mkdir } from 'node:fs/promises';
import path from 'node:path';

const captureDir = path.resolve('docs/security-evidence/screenshots');
async function captureUnique(page: import('@playwright/test').Page, filename: string) {
  await mkdir(captureDir, { recursive: true });
  const stem = path.basename(filename, path.extname(filename));
  let candidate = path.join(captureDir, filename);
  for (let suffix = 1; ; suffix += 1) {
    try { await access(candidate); candidate = path.join(captureDir, `${stem}-${suffix}.png`); }
    catch { await page.screenshot({ path: candidate, fullPage: false }); return candidate; }
  }
}

test('catalogue treats an untrusted query parameter as inert text', async ({ page }) => {
  const writes: string[] = [];
  page.on('request', request => { if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) writes.push(request.method()); });
  const payload = '<img src=x onerror="window.__catalogueXss=1"><svg onload="window.__catalogueSvgXss=1"></svg>';
  await page.goto(`/catalogue?q=${encodeURIComponent(payload)}`);
  await expect(page.getByRole('textbox', { name: 'Rechercher une annonce' })).toHaveValue(payload.slice(0, 80));
  await expect(page.locator('img[src="x"], svg[onload]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as Window & { __catalogueXss?: number; __catalogueSvgXss?: number }).__catalogueXss)).toBeUndefined();
  expect(await page.evaluate(() => (window as Window & { __catalogueSvgXss?: number }).__catalogueSvgXss)).toBeUndefined();
  await captureUnique(page, 'SEC_004_UNTRUSTED_CATALOGUE_QUERY.png');
  expect(writes).toEqual([]);
});
