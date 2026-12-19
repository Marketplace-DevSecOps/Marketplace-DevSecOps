import { spawnSync } from 'node:child_process';
import { access, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const edge = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const outputRoot = resolve(process.env.EVIDENCE_DIR || '../Hanane/captures/application');
const origin = new URL(process.env.APP_ORIGIN || 'http://localhost:5173');
const browserName = 'Microsoft Edge headless';
await access(edge);
const health = await fetch(new URL('/', origin), { signal: AbortSignal.timeout(5000) });
if (!health.ok) throw new Error(`Application is not available (${health.status}).`);
const html = await health.text();
if (!html.includes('<div id="root"></div>')) throw new Error('The URL did not return the Marketplace Web application shell.');

await mkdir(outputRoot, { recursive: true });
const runId = new Date().toISOString().replace(/[:.]/g, '-') + '-' + process.pid;
const output = join(outputRoot, `run-${runId}`);
await mkdir(output, { recursive: false });
const screenshots = [];

async function capture(folder, file, route, width, height, state) {
  const directory = join(output, folder);
  await mkdir(directory, { recursive: true });
  const destination = join(directory, file);
  try { await access(destination); throw new Error(`Refusing to overwrite evidence: ${destination}`); }
  catch (error) { if (error?.code !== 'ENOENT') throw error; }

  const profile = join(tmpdir(), `marketplace-capture-${runId}-${Math.random().toString(16).slice(2)}`);
  try {
    const target = new URL(route, origin).href;
    const result = spawnSync(edge, [
      '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-features=Vulkan',
      '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', `--user-data-dir=${profile}`,
      `--window-size=${width},${height}`, '--force-device-scale-factor=1', `--screenshot=${destination}`, target,
    ], { encoding: 'utf8', timeout: 30000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Edge capture failed (${result.status}): ${(result.stderr || '').slice(-1000)}`);
    const image = await readFile(destination);
    if (image.length < 1000 || image.toString('hex', 0, 8) !== '89504e470d0a1a0a') throw new Error(`Edge did not produce a valid PNG: ${destination}`);
    const dimensions = { width: image.readUInt32BE(16), height: image.readUInt32BE(20) };
    if (dimensions.width !== width || dimensions.height !== height) {
      throw new Error(`PNG pixel dimensions ${dimensions.width}x${dimensions.height} differ from requested ${width}x${height}.`);
    }
    screenshots.push({ file: `${folder}/${file}`, route, state, requestedWindow: `${width}x${height}`, pngPixels: `${dimensions.width}x${dimensions.height}` });
  } finally {
    await rm(profile, { recursive: true, force: true });
  }
}

const pages = [
  ['02-accueil', 'HOME_001_desktop.png', '/', 1280, 900, 'Accueil desktop'],
  ['02-accueil', 'HOME_002_mobile.png', '/', 390, 844, 'Accueil mobile'],
  ['03-catalogue', 'CAT_001_desktop.png', '/catalogue', 1280, 900, 'Catalogue desktop'],
  ['03-catalogue', 'CAT_002_mobile.png', '/catalogue', 390, 844, 'Catalogue mobile'],
  ['05-authentification', 'AUTH_001_connexion.png', '/connexion', 390, 844, 'Formulaire de connexion'],
];
for (const [folder, file, route, width, height, state] of pages) {
  await capture(folder, file, route, width, height, state);
}

const manifest = {
  generatedAt: new Date().toISOString(),
  browser: browserName,
  applicationOrigin: origin.origin,
  note: 'PNG pixel sizes are verified. The script does not measure window.innerWidth/window.innerHeight and does not capture security scan results.',
  screenshots,
};
await writeFile(join(output, 'capture-results.json'), `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' });
console.log(JSON.stringify({ output, screenshots }, null, 2));
