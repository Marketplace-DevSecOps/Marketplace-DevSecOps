import { expect, test, type Page } from '@playwright/test';
import { mkdir, access } from 'node:fs/promises';
import path from 'node:path';

const capturesDir = path.resolve('captures/group-2');
const viewports = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
];

async function captureUnique(page: Page, baseName: string) {
  await mkdir(capturesDir, { recursive: true });
  let candidate = path.join(capturesDir, `${baseName}.png`);
  let suffix = 1;
  while (true) {
    try {
      await access(candidate);
      candidate = path.join(capturesDir, `${baseName}-${suffix++}.png`);
    } catch {
      break;
    }
  }
  await page.screenshot({ path: candidate, fullPage: false });
}

test('homepage, catalogue, navigation and API remain usable across viewports', async ({ page, request }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedRequests: string[] = [];
  const abortedRequests: string[] = [];
  const faviconErrors: string[] = [];
  const unsafeMethods: string[] = [];
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const detail = `${message.location().url}: ${message.text()}`;
    if (message.location().url.endsWith('/favicon.ico')) faviconErrors.push(detail);
    else consoleErrors.push(detail);
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('requestfailed', (req) => {
    const detail = `${req.method()} ${req.url()}: ${req.failure()?.errorText ?? 'failed'}`;
    if (req.failure()?.errorText === 'net::ERR_ABORTED') abortedRequests.push(detail);
    else failedRequests.push(detail);
  });
  page.on('request', (req) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method())) unsafeMethods.push(`${req.method()} ${req.url()}`);
  });

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    const homeResponse = await page.goto('/');
    await page.waitForLoadState('networkidle');
    expect(homeResponse?.ok(), `home response at ${viewport.width}px`).toBeTruthy();
    await expect(page.locator('main h1')).toBeVisible();
    const navigation = page.getByRole('navigation', { name: 'Navigation principale' });
    const menuToggle = page.getByRole('button', { name: 'Ouvrir la navigation principale' });
    if (await menuToggle.isVisible()) {
      await expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
      await expect(navigation).toBeHidden();
    } else {
      await expect(navigation).toBeVisible();
    }
    expect(await page.evaluate(() => [window.innerWidth, window.innerHeight])).toEqual([viewport.width, viewport.height]);
    const homeOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(homeOverflow, `homepage horizontal overflow at ${viewport.width}px`).toBe(false);
    await captureUnique(page, `home-${viewport.width}x${viewport.height}`);

    if (await menuToggle.isVisible()) {
      await menuToggle.click();
      const closeToggle = page.getByRole('button', { name: 'Fermer la navigation principale' });
      await expect(closeToggle).toHaveAttribute('aria-expanded', 'true');
      await expect(navigation).toBeVisible();
      if (viewport.width <= 390) await captureUnique(page, `nav-open-${viewport.width}x${viewport.height}`);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: 'Ouvrir la navigation principale' })).toHaveAttribute('aria-expanded', 'false');
    }

    const explore = page.getByRole('link', { name: 'Explorer', exact: true });
    if (await explore.isVisible()) await explore.click();
    else await page.goto('/catalogue');
    await expect(page).toHaveURL(/\/catalogue$/);
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.locator('.catalog-results')).toHaveAttribute('aria-busy', 'false', { timeout: 15_000 });
    expect(await page.evaluate(() => [window.innerWidth, window.innerHeight])).toEqual([viewport.width, viewport.height]);
    const catalogOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(catalogOverflow, `catalogue horizontal overflow at ${viewport.width}px`).toBe(false);
    await captureUnique(page, `catalogue-${viewport.width}x${viewport.height}`);
  }

  for (const endpoint of ['/api/v1/categories', '/api/v1/products']) {
    const response = await request.get(`http://localhost:3000${endpoint}`);
    expect(response.ok(), `${endpoint} should respond successfully to GET`).toBeTruthy();
  }
  console.log('Cancelled duplicate GETs during React mount: ' + abortedRequests.length);
  console.log('Missing favicon 404s: ' + faviconErrors.length);
  expect(unsafeMethods, 'browser run must remain read-only').toEqual([]);
  expect(failedRequests, 'no failed browser requests beyond cancelled GETs').toEqual([]);
  expect(pageErrors, 'no uncaught browser errors').toEqual([]);
  expect(consoleErrors, 'no browser console errors beyond the missing favicon').toEqual([]);
});
