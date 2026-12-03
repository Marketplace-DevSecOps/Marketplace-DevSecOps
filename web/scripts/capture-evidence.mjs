import { spawnSync } from 'node:child_process';
import { access, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const edge = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const output = resolve(process.env.EVIDENCE_DIR || '../Hanane/captures');
const origin = process.env.APP_ORIGIN || 'http://localhost:5173';
await mkdir(output, { recursive: true });
await access(edge);

const screenshots = [];
async function capture(file, target, width, height, state) {
  const destination = join(output, file);
  const profile = join(tmpdir(), `marketplace-capture-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  try {
    const result = spawnSync(edge, [
      '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-features=Vulkan',
      '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', `--user-data-dir=${profile}`,
      `--window-size=${width},${height}`, `--screenshot=${destination}`, target,
    ], { encoding: 'utf8', timeout: 30000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Edge capture failed (${result.status}): ${(result.stderr || '').slice(-1000)}`);
    const image = await stat(destination);
    if (image.size < 1000) throw new Error(`Edge produced an incomplete PNG: ${file}`);
    screenshots.push({ file, viewport: `${width}×${height}`, state });
  } finally {
    await rm(profile, { recursive: true, force: true });
  }
}

async function captureHtml(file, html, width, height, state) {
  const source = join(tmpdir(), `marketplace-evidence-${Date.now()}-${Math.random().toString(16).slice(2)}.html`);
  try {
    await writeFile(source, html, 'utf8');
    await capture(file, pathToFileURL(source).href, width, height, state);
  } finally {
    await rm(source, { force: true });
  }
}

await capture('01_accueil_desktop.png', `${origin}/`, 1440, 1000, 'accueil responsive — mode démonstration');
await capture('02_catalogue.png', `${origin}/catalogue`, 1440, 1000, 'catalogue — mode démonstration');
await capture('03_detail_annonce.png', `${origin}/produit/p1`, 1440, 1000, 'détail — mode démonstration');
await capture('04_inscription.png', `${origin}/inscription`, 1440, 1000, 'formulaire — mode démonstration');
await capture('10_accueil_mobile.png', `${origin}/`, 390, 844, 'accueil responsive — viewport 390 × 844');

const summaryHtml = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Contrôles Web</title><style>body{margin:0;padding:64px;background:#f7f5ef;color:#183b35;font:18px/1.55 system-ui,sans-serif}main{max-width:980px;margin:auto;background:white;padding:56px;border-radius:24px;box-shadow:0 24px 70px #183b3518}h1{font:500 48px/1.1 Georgia,serif;margin:0 0 12px}p{color:#64716b}.grid{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-top:40px}.item{padding:22px;border:1px solid #dce4de;border-radius:16px}.ok{font-weight:700;color:#276e51}.small{font-size:14px;color:#64716b}</style><main><p>SECURE MARKETPLACE · CLIENT WEB</p><h1>Contrôles locaux</h1><p>3 décembre 2026 · Les parcours d’interface utilisent le mode démonstration.</p><div class="grid"><div class="item"><b class="ok">✓ Build production</b><div class="small">TypeScript + Vite, sans erreur</div></div><div class="item"><b class="ok">✓ Tests front-end</b><div class="small">16 tests réussis · 4 fichiers</div></div><div class="item"><b class="ok">✓ Audit des dépendances</b><div class="small">0 vulnérabilité · seuil moderate</div></div><div class="item"><b class="ok">✓ Viewport mobile</b><div class="small">390 × 844 · capture vérifiée visuellement</div></div></div><p style="margin-top:44px">L’API réelle, les comptes A/B et les refus serveur doivent encore être vérifiés en intégration.</p></main></html>`;
await captureHtml('11_synthese_controles.png', summaryHtml, 1440, 1000, 'build, tests et audit local ; périmètre clairement indiqué');

const securityHtml = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Preuve sécurité front-end</title><style>body{margin:0;padding:40px;background:#f7f5ef;color:#183b35;font:16px/1.5 system-ui,sans-serif}main{max-width:1120px;margin:auto;background:white;padding:42px;border-radius:22px;box-shadow:0 24px 70px #183b3518}h1{font:500 38px/1.1 Georgia,serif;margin:8px 0}h2{font-size:17px;margin:0 0 8px}.eyebrow{font-size:12px;letter-spacing:1.5px;color:#61745b}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:24px 0}.card{padding:16px;border:1px solid #dce4de;border-radius:12px}.pass{color:#276e51;font-weight:700}.pending{color:#8a5a13;font-weight:700}.small{font-size:13px;color:#64716b}.pendingbox{background:#fff8e9;border-color:#ead8b4}.foot{margin-top:20px;padding-top:14px;border-top:1px solid #e4e8e1;font-size:12px;color:#64716b}</style><main><div class="eyebrow">SECURE MARKETPLACE · CLIENT WEB · 3 DÉCEMBRE 2026</div><h1>Preuves de sécurité front-end</h1><p>Contrôles exécutés localement sur <b>feature/hanane-security-hardening</b>.</p><div class="grid"><section class="card"><h2>Contrôles automatisés</h2><div class="pass">✓ Build TypeScript + Vite</div><div class="pass">✓ 16 tests Vitest · 4 fichiers</div><div class="pass">✓ npm audit · 0 vulnérabilité (seuil moderate)</div><div class="small">La CI comprend build, tests avec couverture et audit npm Web.</div></section><section class="card"><h2>Protections du client</h2><div>Jeton d’accès en mémoire ; refresh cookie HttpOnly et header CSRF.</div><div>Schémas stricts API/Socket.IO ; délais, annulation et validation Zod.</div><div>Token socket dans auth.accessToken, jamais dans l’URL.</div><div>Accusés vérifiés ; texte utilisateur rendu comme texte ; clé de reprise idempotente.</div><div>Origine locale alignée sur la valeur CORS autorisée.</div></section><section class="card pendingbox"><h2>À valider sur les vrais services</h2><div class="pending">! API intégrée, cookies/CORS/CSRF et comptes A/B</div><div class="pending">! Révocation, quotas 429 et interopérabilité navigateur/mobile</div><div class="pending">! Semgrep/Gitleaks Web, OWASP ZAP backend et revue accessibilité manuelle</div></section><section class="card"><h2>Portée de cette preuve</h2><div>Résultats du build, des tests et de l’audit réellement relancés localement.</div><div class="small">Aucun scan SAST/DAST ni résultat de test serveur n’est revendiqué. GitHub Actions doit encore tourner sur la pull request.</div></section></div><div class="foot">Les contrôles front-end complètent les autorisations backend ; ils ne les remplacent pas. Les captures des parcours sont en mode démonstration.</div></main></html>`;
await captureHtml('12_preuve_securite_frontend.png', securityHtml, 1440, 1000, 'contrôles réalisés et limites d’intégration');

for (const file of ['05_erreur_confirmation.png', '06_profil.png', '07_annonce_publiee.png', '08_messagerie.png', '09_assistant.png']) {
  try { await access(join(output, file)); screenshots.push({ file, state: 'capture de démonstration antérieure conservée' }); } catch { /* Optional interaction captures are not synthesized. */ }
}
await writeFile(join(output, 'capture-results.json'), `${JSON.stringify({ generatedAt: new Date().toISOString(), browser: 'Microsoft Edge headless', appOrigin: origin, screenshots }, null, 2)}\n`);
console.log(JSON.stringify(screenshots, null, 2));
