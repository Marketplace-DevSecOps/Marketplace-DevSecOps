// Public Expo Web visual checks. Never mocks SecureStore or creates a private session.
// Supply PLAYWRIGHT_MODULE for an existing development installation.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const folder = 'docs/retromarket/captures';
fs.mkdirSync(folder, { recursive: true });
const log = fs.openSync('.expo/retromarket-metro.log', 'w');
const child = spawn(process.execPath, ['scripts/start-demo.mjs', '--mock', '--localhost', '--web', '--max-workers=2'], {
  env: { ...process.env, CI: '1', EXPO_NO_TELEMETRY: '1' }, windowsHide: true, stdio: ['ignore', log, log],
});
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let origin;
const probe = () => new Promise(resolve => {
  const port = fs.readFileSync('.expo/retromarket-metro.log','utf8').match(/Waiting on http:\/\/localhost:(\d+)/)?.[1];
  if (!port) return resolve(false);
  origin = 'http://127.0.0.1:' + port;
  const req = http.get(origin, response => { response.resume(); resolve(response.statusCode === 200); });
  req.on('error', () => resolve(false)); req.setTimeout(1000, () => { req.destroy(); resolve(false); });
});
const evidence = { platform: 'Expo Web / Chromium on Windows', mode: 'mock development', secureStore: 'unavailable; no bypass',
  nativeExecution: false, privateScreens: 'not captured: no validated native session', viewports: [], checks: [] };
let browser;
async function capture(page, name, fullPage = false) {
  await pause(300);
  await page.screenshot({ path: folder + '/apres-' + name + '.png', fullPage });
}
(async () => {
  let up = false;
  for (let i = 0; i < 90; i++) { if (await probe()) { up = true; break; } await pause(1000); }
  if (!up) throw new Error('Metro unavailable in this execution environment');
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--no-proxy-server'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.getByText('Clavier fictif', { exact: true }).waitFor({ timeout: 120000 });
  await pause(900); await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[320,568],[360,800],[390,844],[430,932],[768,1024],[844,390]]) {
    await page.setViewportSize({ width, height });
    await page.getByText('Clavier fictif', { exact: true }).waitFor();
    await pause(350);
    await capture(page, 'explorer-' + width + 'x' + height);
    const card = await page.getByRole('link', { name: /Prix.*Vendeur/ }).first().boundingBox();
    const keyboardCard = await page.getByRole('link', { name: /Clavier fictif/ }).boundingBox();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    evidence.viewports.push({ width, height, firstCard: card, keyboardCard, horizontalOverflow: overflow });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Filtres', exact: true }).click();
  await page.getByLabel('Prix minimum (MAD)', { exact: true }).waitFor();
  await capture(page, 'filtres-390x844');
  await page.getByLabel('Prix minimum (MAD)', { exact: true }).fill('12.345');
  await capture(page, 'filtres-invalides-390x844');
  await page.getByRole('button', { name: 'Réinitialiser les filtres' }).click();
  await page.getByRole('button', { name: 'Voir les annonces' }).click();
  await page.getByLabel('Rechercher des produits', { exact: true }).fill('objet-sans-correspondance');
  await page.getByText('Aucun produit disponible', { exact: true }).waitFor();
  await capture(page, 'recherche-vide-390x844');
  await page.getByRole('button', { name: 'Effacer la recherche' }).click();
  await page.getByText('Clavier fictif', { exact: true }).waitFor();
  await page.getByRole('link', { name: /Clavier fictif/ }).click();
  await page.getByRole('heading', { name: 'Clavier fictif', exact: true }).waitFor();
  await capture(page, 'fiche-sans-media-390x844');
  await page.getByText('Description', { exact: true }).scrollIntoViewIfNeeded();
  await capture(page, 'fiche-description-390x844');
  const contact = page.getByRole('link', { name: 'Contacter le vendeur', exact: true });
  const target = new URL(await contact.getAttribute('href'), origin);
  if (target.searchParams.get('returnTo') !== new URL(page.url()).pathname) throw new Error('Missing product return path');
  await contact.click();
  await page.waitForURL('**/login**'); await pause(600);
  evidence.checks.push({ name: 'guest contact', destination: new URL(page.url()).pathname });
  await capture(page, 'connexion-retour-produit-390x844');
  await page.goto(origin + '/register', { waitUntil: 'domcontentloaded' });
  const email = page.getByLabel('Adresse e-mail', { exact: true });
  await pause(1200);
  if (await email.isVisible()) {
    await page.getByLabel('Nom public', { exact: true }).fill('Compte fictif');
    await email.fill('fictif@example.invalid');
    await page.getByLabel('Mot de passe', { exact: true }).fill('abcd1234');
    await page.getByLabel('Confirmation du mot de passe', { exact: true }).fill('abcd1234');
    await page.getByRole('button', { name: 'Créer mon compte', exact: true }).click();
    await capture(page, 'inscription-invalide-390x844', true);
  } else {
    await capture(page, 'session-indisponible-390x844');
    evidence.checks.push({ name: 'registration browser', result: 'blocked by existing session recovery' });
  }
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.getByText('Clavier fictif', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Ouvrir l’assistant', exact: true }).click();
  await page.getByLabel('Question à l’assistant', { exact: true }).waitFor();
  await capture(page, 'assistant-invite-390x844');
  await page.getByRole('button', { name: 'Fermer l’assistant', exact: true }).click();
  await page.goto(origin + '/products/invalid', { waitUntil: 'domcontentloaded' });
  await page.getByText('Lien produit invalide', { exact: true }).waitFor();
  await capture(page, 'lien-invalide-390x844');
  evidence.checks.push({ name: 'invalid product link', result: 'rejected' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.getByText('Clavier fictif', { exact: true }).waitFor();
  await capture(page, 'mouvement-reduit-390x844');
  fs.writeFileSync('docs/retromarket/visual-results.json', JSON.stringify(evidence, null, 2));
  process.stdout.write(JSON.stringify(evidence, null, 2) + '\n');
})().catch(error => {
  fs.writeFileSync('docs/retromarket/visual-results.json', JSON.stringify({ ...evidence, error: String(error).split('\n')[0] }, null, 2));
  process.stderr.write(String(error) + '\n'); process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close();
  const killer = spawn(require('node:path').join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  killer.on('close', () => process.exit(process.exitCode ?? 0));
  setTimeout(() => process.exit(process.exitCode ?? 0), 4000);
});
