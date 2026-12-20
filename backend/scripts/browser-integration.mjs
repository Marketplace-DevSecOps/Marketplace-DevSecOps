import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Actual compiled Web UI, shared backend and actual mobile services; private raw reports are discarded. */
export async function runBrowserIntegration({ repository, temporary, apiURL, port, accounts, password, productId, conversationId, env }) {
  const web = join(repository, 'web'), report = join(temporary, 'browser.raw.json'), output = join(temporary, 'browser-artifacts');
  const dist = join(temporary, 'browser-dist');
  const api = new URL(apiURL); api.hostname = 'localhost';
  const testEnv = { ...env, VITE_API_BASE_URL: api.href.replace(/\/$/, ''), VITE_DEMO_MODE: 'false', VITE_ALLOW_LOCAL_HTTP: 'true',
    TEAM_WEB_URL: `http://localhost:${port}`, TEAM_BROWSER_REPORT: report, TEAM_BROWSER_OUTPUT: output,
    TEAM_TEST_PASSWORD: password, TEAM_TEST_A_EMAIL: accounts[0].email, TEAM_TEST_B_EMAIL: accounts[1].email,
    TEAM_TEST_C_EMAIL: accounts[2].email, TEAM_TEST_PRODUCT_ID: productId, TEAM_TEST_CONVERSATION_ID: conversationId };
  const run = args => new Promise(resolve => {
    const child = spawn(process.execPath, args, { cwd: web, env: testEnv, windowsHide: true, shell: false, stdio: 'ignore', timeout: 240000 });
    child.once('error', () => resolve(-1)); child.once('close', code => resolve(code));
  });
  const result = { status: 'blocked', platform: process.platform, browser: process.platform === 'win32' ? 'Microsoft Edge / Chromium' : 'Chromium',
    headless: true, browserSandbox: true, nativeMobileValidated: false, provider: 'mock', passed: 0, failed: 0, skipped: 0, cases: [], code: null };
  if (await run(['node_modules/vite/bin/vite.js', 'build', '--outDir', dist]) !== 0) { result.code = 'web_build_failed'; return result; }
  const { createStaticServer } = await import(pathToFileURL(join(web, 'server.mjs')).href);
  const server = createStaticServer(dist); // CSP consumes the same public origin emitted by Vite.
  try {
    await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
    const code = await run(['node_modules/@playwright/test/cli.js', 'test', '--config', 'playwright.integration.config.ts']);
    if (existsSync(report)) {
      const raw = JSON.parse(readFileSync(report, 'utf8'));
      const collect = suites => suites.flatMap(suite => [...(suite.specs ?? []), ...collect(suite.suites ?? [])]);
      result.cases = collect(raw.suites ?? []).map(spec => ({ id: spec.title.match(/PROJECT-BROWSER-\d+/)?.[0],
        status: spec.tests.every(test => test.results.some(attempt => attempt.status === 'passed')) ? 'passed'
          : spec.tests.some(test => test.results.some(attempt => ['failed', 'timedOut'].includes(attempt.status))) ? 'failed' : 'not_executed' }));
      result.passed = result.cases.filter(test => test.status === 'passed').length;
      result.failed = result.cases.filter(test => test.status === 'failed').length;
      result.skipped = result.cases.filter(test => test.status === 'not_executed').length;
      // No assertion bodies or DOM snapshots leave the private temporary directory.
      const launchFailed = JSON.stringify(raw.errors ?? []).includes('browserType.launch')
        || collect(raw.suites ?? []).some(spec => spec.tests.some(test => test.results.some(attempt => (attempt.errors ?? []).some(error => String(error.message).includes('browserType.launch')))));
      if (launchFailed) {
        // A beforeAll launch failure is not an executed application scenario.
        result.cases = result.cases.map(test => ({ ...test, status: 'not_executed' }));
        result.passed = 0; result.failed = 0; result.skipped = result.cases.length;
      }
      result.code = code === 0 ? null : launchFailed ? 'browser_launch_unavailable' : 'browser_scenario_failed';
      rmSync(report);
    } else result.code = 'browser_runner_unavailable';
    result.status = code === 0 && result.passed === 6 && result.failed === 0 && result.skipped === 0 ? 'passed' : result.code === 'browser_launch_unavailable' ? 'blocked' : 'failed';
    return result;
  } finally {
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  }
}
