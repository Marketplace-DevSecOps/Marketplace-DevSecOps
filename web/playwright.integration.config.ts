import { defineConfig } from '@playwright/test';

const baseURL = process.env.TEAM_WEB_URL;
if (!baseURL || new URL(baseURL).hostname !== 'localhost') throw new Error('Use the isolated project integration runner');
const channel = process.env.PLAYWRIGHT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined);
if (channel && !['msedge', 'chrome'].includes(channel)) throw new Error('Unsupported test browser channel');

export default defineConfig({
  testDir: './integration/browser', fullyParallel: false, workers: 1, retries: 0, timeout: 45000,
  reporter: [['json', { outputFile: process.env.TEAM_BROWSER_REPORT }]],
  outputDir: process.env.TEAM_BROWSER_OUTPUT,
  use: { baseURL, browserName: 'chromium', channel, headless: true,
    launchOptions: { chromiumSandbox: true }, viewport: { width: 1280, height: 800 },
    screenshot: 'off', trace: 'off', video: 'off' },
});
