import { expect, test } from '@playwright/test';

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
  expect(apiRequests.length).toBeGreaterThan(0);
  expect(writes).toEqual([]);
});
