// Development utilities only: Playwright, Metro and the file system are replaced by doubles.
// The tests check what each script asks them to do (files written, checks recorded, cleanup performed).
/* eslint-disable @typescript-eslint/no-explicit-any */
const ORIGIN = 'http://127.0.0.1:8081';

function locator(options: { visible?: boolean } = {}) {
  const item: any = {
    waitFor: jest.fn(async () => undefined), click: jest.fn(async () => undefined), fill: jest.fn(async () => undefined),
    scrollIntoViewIfNeeded: jest.fn(async () => undefined), screenshot: jest.fn(async () => undefined),
    boundingBox: jest.fn(async () => ({ x: 0, y: 0, width: 100, height: 50 })),
    isVisible: jest.fn(async () => options.visible ?? true),
    getAttribute: jest.fn(async () => '/login?returnTo=/products/1'),
  };
  item.first = () => item;
  return item;
}
function pageDouble(options: { visible?: boolean } = {}) {
  const page: any = {
    goto: jest.fn(async () => undefined), setViewportSize: jest.fn(async () => undefined), setContent: jest.fn(async () => undefined),
    screenshot: jest.fn(async () => undefined), emulateMedia: jest.fn(async () => undefined), waitForURL: jest.fn(async () => undefined),
    evaluate: jest.fn(async () => false), url: jest.fn(() => ORIGIN + '/products/1'),
    getByText: jest.fn(() => locator(options)), getByRole: jest.fn(() => locator(options)), getByLabel: jest.fn(() => locator(options)),
    locator: jest.fn(() => locator(options)),
  };
  return page;
}
async function settle(done: () => boolean, useTimers: boolean) {
  for (let turn = 0; turn < 400 && !done(); turn++) {
    if (useTimers) await jest.advanceTimersByTimeAsync(500);
    else await new Promise<void>(resolve => setImmediate(resolve));
  }
  expect(done()).toBe(true);
}

describe('render-brand.cjs', () => {
  afterEach(() => { process.exitCode = undefined; });
  function load(launch: () => Promise<unknown>) {
    const readFileSync = jest.fn((path: string) => '<svg viewBox="0 0 1 1"></svg> ' + path);
    jest.isolateModules(() => {
      jest.doMock('node:fs', () => ({ readFileSync }));
      jest.doMock('playwright', () => ({ chromium: { launch } }), { virtual: true });
      require('../../scripts/render-brand.cjs');
    });
    return { readFileSync };
  }
  it('renders every brand PNG and always closes the browser', async () => {
    const page = pageDouble();
    const browser = { newPage: jest.fn(async () => page), close: jest.fn(async () => undefined) };
    const shots: string[] = [];
    page.locator.mockImplementation(() => ({ screenshot: jest.fn(async (options: { path: string }) => { shots.push(options.path); }) }));
    const { readFileSync } = load(async () => browser);
    await settle(() => browser.close.mock.calls.length > 0, false);
    expect(shots).toEqual([24, 32, 48, 72, 96, 144].map(size => 'assets/brand/mark-' + size + '.png')
      .concat(['assets/brand/icon.png', 'assets/brand/adaptive.png', 'assets/brand/monochrome.png', 'assets/brand/splash.png']));
    expect(page.setContent.mock.calls[0][0]).toContain('<svg width="24" height="24" ');
    expect(page.setContent.mock.calls.at(-1)[0]).toContain('<svg width="192" height="192" ');
    expect(readFileSync).toHaveBeenCalledWith('assets/brand/monochrome.svg', 'utf8');
    expect(process.exitCode).toBeUndefined();
  });
  it('reports a rendering failure, closes the browser and sets a failing exit code', async () => {
    const page = pageDouble();
    page.setContent.mockRejectedValue(new Error('render failure'));
    const browser = { newPage: jest.fn(async () => page), close: jest.fn(async () => undefined) };
    const stderr = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
    load(async () => browser);
    await settle(() => process.exitCode === 1, false);
    expect(browser.close).toHaveBeenCalledTimes(1);
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining('render failure'));
  });
});

describe('retromarket-visual.cjs', () => {
  let exit: jest.SpyInstance;
  let written: Record<string, any>;
  let spawned: Array<{ command: string; args: string[] }>;
  beforeEach(() => {
    jest.useFakeTimers();
    exit = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
    written = {}; spawned = [];
  });
  afterEach(() => { jest.useRealTimers(); process.exitCode = undefined; delete process.env.PLAYWRIGHT_MODULE; });
  function run(launch: () => Promise<unknown>) {
    jest.isolateModules(() => {
      jest.doMock('node:fs', () => ({
        mkdirSync: jest.fn(), openSync: jest.fn(() => 3),
        readFileSync: jest.fn(() => 'Waiting on http://localhost:8081'),
        writeFileSync: jest.fn((path: string, content: string) => { written[path] = JSON.parse(content); }),
      }));
      jest.doMock('node:http', () => ({ get: jest.fn((_url: string, handler: (response: unknown) => void) => {
        handler({ statusCode: 200, resume: jest.fn() });
        return { on: jest.fn(), setTimeout: jest.fn(), destroy: jest.fn() };
      }) }));
      jest.doMock('node:child_process', () => ({ spawn: jest.fn((command: string, args: string[]) => {
        spawned.push({ command, args });
        return { pid: 4242, on: (event: string, handler: () => void) => { if (event === 'close') handler(); } };
      }) }));
      jest.doMock('playwright', () => ({ chromium: { launch } }), { virtual: true });
      require('../../scripts/retromarket-visual.cjs');
    });
  }
  it('captures the six viewports and the guest journey, then stops Metro with an absolute taskkill path', async () => {
    const page = pageDouble();
    const browser = { newPage: jest.fn(async () => page), close: jest.fn(async () => undefined) };
    run(async () => browser);
    await settle(() => exit.mock.calls.length > 0, true);
    const evidence = written['docs/retromarket/visual-results.json'];
    expect(evidence.viewports.map((entry: any) => [entry.width, entry.height])).toEqual([[320, 568], [360, 800], [390, 844], [430, 932], [768, 1024], [844, 390]]);
    expect(evidence.viewports.every((entry: any) => entry.horizontalOverflow === false)).toBe(true);
    expect(evidence.checks).toEqual(expect.arrayContaining([
      { name: 'guest contact', destination: '/products/1' }, { name: 'invalid product link', result: 'rejected' },
    ]));
    expect(evidence.error).toBeUndefined();
    expect(page.emulateMedia).toHaveBeenCalledWith({ reducedMotion: 'reduce' });
    expect(page.screenshot.mock.calls.map((call: any[]) => call[0].path)).toContain('docs/retromarket/captures/apres-explorer-390x844.png');
    expect(page.screenshot.mock.calls.map((call: any[]) => call[0].path)).toContain('docs/retromarket/captures/apres-inscription-invalide-390x844.png');
    expect(browser.close).toHaveBeenCalledTimes(1);
    const killer = spawned.at(-1)!;
    expect(killer.command).toMatch(/System32[\\/]taskkill\.exe$/);
    expect(killer.command).toMatch(/^([A-Za-z]:)?[\\/]/);
    expect(killer.args).toEqual(['/PID', '4242', '/T', '/F']);
    expect(spawned[0]!.args).toContain('--web');
    expect(exit).toHaveBeenCalledWith(0);
  });
  it('records the blocked registration page when the form is not displayed', async () => {
    const page = pageDouble({ visible: false });
    const browser = { newPage: jest.fn(async () => page), close: jest.fn(async () => undefined) };
    run(async () => browser);
    await settle(() => exit.mock.calls.length > 0, true);
    const evidence = written['docs/retromarket/visual-results.json'];
    expect(evidence.checks).toContainEqual({ name: 'registration browser', result: 'blocked by existing session recovery' });
    expect(page.screenshot.mock.calls.map((call: any[]) => call[0].path)).toContain('docs/retromarket/captures/apres-session-indisponible-390x844.png');
  });
  it('writes the first error line and exits with a failure when the browser cannot start', async () => {
    run(async () => { throw new Error('first line\nsecond line'); });
    await settle(() => exit.mock.calls.length > 0, true);
    expect(written['docs/retromarket/visual-results.json'].error).toBe('Error: first line');
    expect(exit).toHaveBeenCalledWith(1);
  });
});
