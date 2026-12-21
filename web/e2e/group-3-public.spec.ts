import { expect, test, type Page } from '@playwright/test';
import { access, mkdir } from 'node:fs/promises';
import path from 'node:path';

const captureDir = path.resolve(process.env.RETRO_CAPTURE_DIR || 'captures/group-3');
const viewports = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
];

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

test('public marketplace demo UI stays responsive and interactive at the target widths', async ({ page }) => {
  const errors: string[] = [];
  const unsafeMethods: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) unsafeMethods.push(`${request.method()} ${request.url()}`);
  });

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.locator('.demo-banner')).toBeVisible();
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.locator('.discovery .category-card')).toHaveCount(5);
    expect(await page.evaluate(() => [window.innerWidth, window.innerHeight])).toEqual([viewport.width, viewport.height]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await captureUnique(page, `g3-home-demo-${viewport.width}x${viewport.height}.png`);

    const menu = page.getByRole('button', { name: 'Ouvrir la navigation principale' });
    if (await menu.isVisible()) {
      await menu.click();
      await expect(page.getByRole('navigation', { name: 'Navigation principale' })).toBeVisible();
      await page.waitForTimeout(250); // Let the existing entrance transition finish before capturing.
      if (viewport.width <= 390) await captureUnique(page, `g3-nav-open-demo-${viewport.width}x${viewport.height}.png`);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: 'Ouvrir la navigation principale' })).toHaveAttribute('aria-expanded', 'false');
    }

    await page.goto('/catalogue');
    await expect(page.locator('.catalog-results')).toHaveAttribute('aria-busy', 'false');
    await expect(page.locator('.product-card')).toHaveCount(4);
    expect(await page.evaluate(() => [window.innerWidth, window.innerHeight])).toEqual([viewport.width, viewport.height]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await captureUnique(page, `g3-catalogue-demo-${viewport.width}x${viewport.height}.png`);
  }

  await page.goto('/catalogue');
  await page.getByRole('textbox', { name: 'Rechercher une annonce' }).fill('vélo');
  await expect(page.getByText('Vélo de ville')).toBeVisible();
  await expect(page.locator('.product-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Toutes', exact: true }).click();
  await page.getByRole('textbox', { name: 'Prix minimum' }).fill('1000');
  await page.getByRole('textbox', { name: 'Prix maximum' }).fill('1500');
  await expect(page.locator('.product-card')).toHaveCount(1);
  await page.getByRole('combobox', { name: 'Trier par' }).selectOption('price-up');
  await expect(page.getByText('Vélo de ville')).toBeVisible();

  expect(unsafeMethods, 'browser validation must not issue business writes').toEqual([]);
  expect(errors, 'no uncaught browser errors or console errors').toEqual([]);
});
