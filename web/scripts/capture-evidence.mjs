import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const edge = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const output = resolve(process.env.EVIDENCE_DIR || '../Hanane/captures');
const origin = process.env.APP_ORIGIN || 'http://127.0.0.1:5173';
await mkdir(output, { recursive: true });
const profile = join(tmpdir(), `marketplace-evidence-${Date.now()}`);
const browser = spawn(edge, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });

let stderr = '';
let debugPort;
const ready = new Promise((resolveReady, reject) => {
  const timer = setTimeout(() => reject(new Error('Edge DevTools did not start. Set EDGE_PATH to the installed Edge executable.')), 15000);
  browser.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
    const match = stderr.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
    if (match) { debugPort = Number(match[1]); clearTimeout(timer); resolveReady(); }
  });
  browser.once('error', (error) => { clearTimeout(timer); reject(error); });
});

try {
  await ready;
  let targets;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try { targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json(); if (targets.some((target) => target.type === 'page')) break; } catch { /* Edge is still initializing. */ }
    await delay(200);
  }
  const page = targets?.find((target) => target.type === 'page');
  if (!page) throw new Error('No Edge page target became available.');
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolveOpen, reject) => { socket.addEventListener('open', resolveOpen, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let commandId = 0;
  const pending = new Map();
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (!message.id) return;
    const slot = pending.get(message.id);
    if (!slot) return;
    pending.delete(message.id);
    message.error ? slot.reject(new Error(message.error.message)) : slot.resolve(message.result);
  });
  const command = (method, params = {}) => new Promise((resolveCommand, rejectCommand) => {
    const id = ++commandId;
    pending.set(id, { resolve: resolveCommand, reject: rejectCommand });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => (await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
  await command('Page.enable');
  await command('Runtime.enable');
  const screenshots = [];
  const capture = async (filename, url, viewport) => {
    await command('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: viewport.width < 600 });
    await command('Page.navigate', { url });
    await delay(500);
    const metrics = await evaluate('({innerWidth,scrollWidth:document.documentElement.scrollWidth,innerHeight})');
    const png = await command('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
    await writeFile(join(output, filename), Buffer.from(png.data, 'base64'));
    screenshots.push({ file: filename, viewport: `${metrics.innerWidth}×${metrics.innerHeight}`, documentWidth: metrics.scrollWidth, horizontalOverflow: metrics.scrollWidth > metrics.innerWidth });
  };
  const fill = async (selector, value) => evaluate(`(() => { const el=document.querySelector(${JSON.stringify(selector)}); if(!el) throw new Error('Missing field '+${JSON.stringify(selector)}); const proto=el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)}); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
  const click = async (selector) => evaluate(`(() => { const el=document.querySelector(${JSON.stringify(selector)}); if(!el) throw new Error('Missing control '+${JSON.stringify(selector)}); el.click(); return true; })()`);
  const wait = async () => delay(350);

  await capture('01_accueil_desktop.png', `${origin}/`, { width: 1440, height: 1000 });
  await capture('02_catalogue.png', `${origin}/catalogue`, { width: 1440, height: 1000 });
  await capture('03_detail_annonce.png', `${origin}/produit/p1`, { width: 1440, height: 1000 });
  await capture('04_inscription.png', `${origin}/inscription`, { width: 1440, height: 1000 });

  await command('Page.navigate', { url: `${origin}/inscription` }); await wait();
  await fill('#field-nom-public', 'Samira'); await fill('#field-adresse-e-mail', 'samira@example.test');
  await fill('#field-mot-de-passe', 'LongEnoughPass1'); await fill('#field-confirmer-le-mot-de-passe', 'OtherLongPass2');
  await click('.auth-card form button'); await wait();
  const validation = await command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(join(output, '05_erreur_confirmation.png'), Buffer.from(validation.data, 'base64'));
  screenshots.push({ file: '05_erreur_confirmation.png', state: 'confirmation mot de passe invalide' });

  await fill('#field-confirmer-le-mot-de-passe', 'LongEnoughPass1'); await click('.auth-card form button'); await wait();
  await click('a[aria-label="Mon profil"]'); await wait();
  let png = await command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(join(output, '06_profil.png'), Buffer.from(png.data, 'base64'));
  screenshots.push({ file: '06_profil.png', state: 'profil de démonstration' });

  await click('a[href="/annonces/nouvelle"]'); await wait();
  await fill('.listing-form input', 'Lampe de bureau en bois');
  await fill('.listing-form textarea', 'Lampe artisanale, en excellent état et prête à reprendre sa place.');
  await evaluate(`(() => { const el=document.querySelector('.listing-form select'); const setter=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; setter.call(el,'Maison'); el.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await fill('.listing-form input[inputmode="decimal"]', '245.50'); await click('.listing-form button'); await wait();
  png = await command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(join(output, '07_annonce_publiee.png'), Buffer.from(png.data, 'base64'));
  screenshots.push({ file: '07_annonce_publiee.png', state: 'annonce créée dans la session de démonstration' });

  await click('a[href="/messages"]'); await wait(); png = await command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(join(output, '08_messagerie.png'), Buffer.from(png.data, 'base64'));
  screenshots.push({ file: '08_messagerie.png', state: 'messagerie simulée' });
  await click('a[href="/assistant"]'); await wait(); png = await command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(join(output, '09_assistant.png'), Buffer.from(png.data, 'base64'));
  screenshots.push({ file: '09_assistant.png', state: 'assistant local simulé' });
  await capture('10_accueil_mobile.png', `${origin}/`, { width: 390, height: 844 });

  await writeFile(join(output, 'capture-results.json'), `${JSON.stringify({ generatedAt: new Date().toISOString(), browser: 'Microsoft Edge headless', appOrigin: origin, screenshots }, null, 2)}\n`);
  console.log(JSON.stringify(screenshots, null, 2));
  socket.close();
} finally {
  browser.kill();
}
