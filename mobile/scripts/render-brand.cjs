// Development utility only: supply an existing Playwright installation, never used by the app.
const { readFileSync } = require('node:fs');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
    for (const size of [24, 32, 48, 72, 96, 144]) {
      const svg = readFileSync('assets/brand/mark-color.svg', 'utf8').replace('<svg ', '<svg width="' + size + '" height="' + size + '" ');
      await page.setContent('<style>body{margin:0}</style>' + svg);
      await page.locator('svg').screenshot({ path: 'assets/brand/mark-' + size + '.png', omitBackground: true });
    }
    for (const name of ['icon', 'adaptive']) {
      await page.setContent('<style>body{margin:0}</style>' + readFileSync('assets/brand/' + name + '.svg', 'utf8'));
      await page.locator('svg').screenshot({ path: 'assets/brand/' + name + '.png', omitBackground: true });
    }
    const mono = readFileSync('assets/brand/monochrome.svg', 'utf8');
    // The R and circular cutout are transparent in the Android monochrome mask.
    await page.setContent('<style>body{margin:0}</style>' + mono);
    await page.locator('svg').screenshot({ path: 'assets/brand/monochrome.png', omitBackground: true });
    await page.setContent('<style>body{margin:0}</style>' + readFileSync('assets/brand/mark-color.svg', 'utf8').replace('<svg ', '<svg width="192" height="192" '));
    await page.locator('svg').screenshot({ path: 'assets/brand/splash.png', omitBackground: true });
  } finally { await browser.close(); }
})().catch(error => { process.stderr.write(String(error)); process.exitCode = 1; });
