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

test('catalogue API error is rendered neutrally without exposing response details', async ({ page }) => {
  const writes: string[] = [];
  const apiRequests: string[] = [];
  page.on('request', request => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) writes.push(request.method());
    if (request.url().includes('/api/v1/')) apiRequests.push(`${request.method()} ${new URL(request.url()).pathname}`);
  });
  await page.route('**/api/v1/**', async route => route.fulfill({
    status: 500,
    contentType: 'application/json',
    body: JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'fixture-only internal stack SECRET_TEST_SENTINEL' } }),
  }));
  await page.goto('/catalogue');
  await expect(page.getByRole('alert')).toContainText('Le service est temporairement indisponible.');
  await expect(page.getByText(/SECRET_TEST_SENTINEL|fixture-only internal stack/)).toHaveCount(0);
  await expect(page.getByText('Aucune annonce')).toHaveCount(0);
  await captureUnique(page, 'SEC_005_API_ERROR_NEUTRALIZATION_SIMULATED.png');
  expect(apiRequests.length).toBeGreaterThan(0);
  expect(writes).toEqual([]);
});
