import { chromium } from '@playwright/test';
import { readFile, mkdir, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceDir = path.join(root, 'docs/security-evidence');
const screenshotDir = path.join(evidenceDir, 'screenshots');
const vitest = JSON.parse((await readFile(path.join(evidenceDir, 'reports/vitest-results.json'), 'utf8')).replace(/^\uFEFF/, ''));
const audit = JSON.parse((await readFile(path.join(evidenceDir, 'reports/npm-audit.json'), 'utf8')).replace(/^\uFEFF/, ''));
const tests = vitest.testResults.flatMap((file) => file.assertionResults.map((test) => ({
  file: path.relative(root, file.name).replaceAll('\\', '/'),
  name: test.fullName,
  status: test.status,
})));

const evidence = [
  { id: '006', file: 'SEC_006_SESSION_TOKEN_MEMORY.png', title: 'Jeton d’accès en mémoire', ref: 'OWASP A07 · ASVS session management', source: 'src/services/api.ts', match: 'keeps access tokens in memory', kind: 'SIMULÉ', limit: 'Test unitaire avec transport simulé; aucun compte ni serveur d’authentification réel.' },
  { id: '007', file: 'SEC_007_CSRF_CLIENT_GUARD.png', title: 'Garde CSRF avant refresh/logout', ref: 'OWASP A01/A07 · WSTG CSRF', source: 'src/services/api.ts', match: 'does not send logout or refresh requests when the CSRF cookie is absent or malformed', kind: 'SIMULÉ', limit: 'Test unitaire; la validation CSRF côté Backend n’est pas démontrée.' },
  { id: '008', file: 'SEC_008_REFRESH_RACE_AND_RETRY.png', title: 'Refresh coalescé et reprise bornée', ref: 'OWASP A07 · session lifecycle', source: 'src/services/api.ts', match: 'coalesces parallel 401 renewals and retries with the new access token', kind: 'SIMULÉ', limit: 'Réponses fetch simulées; le cookie et endpoint réels ne sont pas testés.' },
  { id: '009', file: 'SEC_009_STALE_SESSION_REJECTED.png', title: 'Réponse de refresh obsolète rejetée', ref: 'OWASP A07 · session lifecycle', source: 'src/services/api.ts', match: 'does not restore an old refresh response after logout or clear the new account', kind: 'SIMULÉ', limit: 'Course de session testée avec promesse différée simulée.' },
  { id: '010', file: 'SEC_010_NO_REPLAY_MUTATION.png', title: 'Mutation non rejouée automatiquement', ref: 'OWASP A04/A07 · API request safety', source: 'src/services/api.ts', match: 'does not automatically replay non-idempotent assistant mutations after 401', kind: 'SIMULÉ', limit: 'Aucune mutation réelle envoyée; comportement vérifié avec fetch mocké.' },
  { id: '011', file: 'SEC_011_SAFE_REDIRECTS.png', title: 'Destinations d’authentification internes', ref: 'OWASP A01 · WSTG unvalidated redirects', source: 'src/app/App.tsx', match: 'rejects an external login return destination', kind: 'SIMULÉ', limit: 'Navigation testée dans React Testing Library, sans fournisseur d’identité réel.' },
  { id: '012', file: 'SEC_012_INPUT_AND_DTO_VALIDATION.png', title: 'Validation des entrées et DTO', ref: 'OWASP A05/A06 · ASVS input validation', source: 'src/domain.ts', match: 'client input and DTO schemas', kind: 'SIMULÉ', limit: 'Validation côté client uniquement; le Backend doit revalider toutes les données.' },
  { id: '013', file: 'SEC_013_PRODUCT_IMAGE_URL_ALLOWLIST.png', title: 'URL d’image limitée à /media/', ref: 'OWASP A05 · contenu externe', source: 'src/services/media.ts', match: 'only keeps same-origin /media/ urls', kind: 'SIMULÉ', limit: 'DTO et URL testés avec fixtures; origine de production non vérifiée.' },
  { id: '014', file: 'SEC_014_UPLOAD_FILE_VALIDATION.png', title: 'Type et taille des images contrôlés', ref: 'OWASP A04/A05 · upload validation', source: 'src/services/media.ts', match: 'checks type and size on the client', kind: 'SIMULÉ', limit: 'Validation navigateur côté client; inspection et validation serveur restent nécessaires.' },
  { id: '015', file: 'SEC_015_SIGNED_UPLOAD_FLOW.png', title: 'Séquence d’upload signée', ref: 'OWASP A01/A04 · autorisation & transport', source: 'src/services/api.ts', match: 'reserves, uploads with the file last, then confirms', kind: 'SIMULÉ', limit: 'Réponses d’API et S3 simulées; aucun fichier n’a été envoyé.' },
  { id: '016', file: 'SEC_016_REALTIME_ACK_VALIDATION.png', title: 'ACK Socket.IO à schéma strict', ref: 'OWASP A08 · intégrité de contrat', source: 'src/services/realtime.ts', match: 'Socket.IO acknowledgement contract accepts only the declared successful payload', kind: 'SIMULÉ', limit: 'ACK testés localement; aucune connexion Socket.IO réelle.' },
  { id: '017', file: 'SEC_017_MESSAGE_SEQUENCE_INTEGRITY.png', title: 'Historique de messages contigu', ref: 'OWASP A08 · intégrité des données', source: 'src/services/messageHistory.ts', match: 'resumes after the contiguous prefix and paginates without combining afterSeq and cursor', kind: 'SIMULÉ', limit: 'Historique fourni par fixtures; autorisation et données Backend non testées.' },
  { id: '018', file: 'SEC_018_LOCAL_HTTP_SECURITY_HEADERS.png', title: 'En-têtes de sécurité du serveur statique local', ref: 'OWASP A02 · ASVS security headers', source: 'server.mjs', match: 'serves product JPEGs with a renderable image MIME type and security headers', kind: 'VALIDÉ RÉELLEMENT', limit: 'Réponse HTTP d’un serveur de test local isolé; cela ne prouve pas les headers du déploiement.' },
  { id: '019', file: 'SEC_019_STATIC_METHOD_AND_PATH_GUARDS.png', title: 'Méthodes et chemins statiques bornés', ref: 'OWASP A01/A05 · méthode & traversal', source: 'server.mjs', match: 'rejects unsupported methods and malformed or escaping paths', kind: 'VALIDÉ RÉELLEMENT', limit: 'Exercé contre le serveur statique local isolé; aucun Backend métier concerné.' },
  { id: '020', file: 'SEC_020_CSP_ORIGIN_VALIDATION.png', title: 'Origines CSP validées', ref: 'OWASP A02 · CSP configuration', source: 'server.mjs', match: 'media upload origin in the CSP refuses a non-https or path-bearing origin', kind: 'VALIDÉ RÉELLEMENT', limit: 'Configuration CSP du serveur local testée; CSP d’hébergement réelle non vérifiée.' },
  { id: '021', file: 'SEC_021_NPM_AUDIT.png', title: 'Audit des dépendances npm', ref: 'OWASP A03 · supply chain', source: 'package.json / package-lock.json', match: null, kind: 'VALIDÉ RÉELLEMENT', limit: 'Audit du registre à la date d’exécution seulement; provenance et pipeline non audités.' },
  { id: '022', file: 'SEC_022_API_ORIGIN_POLICY.png', title: 'Origine API distante exige HTTPS', ref: 'OWASP A02/A04 · transport configuration', source: 'config.ts, vite.config.ts', match: 'public API build configuration rejects an unsafe build input: http://api.example.com/api/v1', kind: 'SIMULÉ', limit: 'Configuration testée en fonction locale; le TLS effectif de production n’est pas sondé.' },
  { id: '023', file: 'SEC_023_RATE_LIMIT_ACK_VALIDATION.png', title: 'Erreur de quota temps réel normalisée', ref: 'OWASP A04/A08 · intégrité et abus', source: 'src/services/realtime.ts', match: 'keeps the stable rate-limit code, retry delay, and correlation reference', kind: 'SIMULÉ', limit: 'ACK simulé; quota et rate limit serveur non exercés.' },
  { id: '024', file: 'SEC_024_SESSION_DISCONNECT_CLEANUP.png', title: 'Déconnexion de session retire la conversation privée', ref: 'OWASP A01/A07 · état de session', source: 'src/app/LiveMessages.tsx', match: 'removes the private conversation and its listeners on forced session disconnection', kind: 'SIMULÉ', limit: 'Événement session Socket.IO testé avec mocks; serveur réel non connecté.' },
  { id: '025', file: 'SEC_025_AI_NO_CALL_WITHOUT_SESSION.png', title: 'Assistant sans session : aucun appel API', ref: 'OWASP A01/A07 · contrôle UX et quota', source: 'src/app/App.tsx', match: 'never calls the assistant API when the live assistant has no session', kind: 'SIMULÉ', limit: 'Test client mocké; l’autorisation et les quotas IA serveur restent non validés.' },
  { id: '026', file: 'SEC_026_INVALID_LISTING_NOT_SAVED.png', title: 'Annonce invalide refusée avant callback', ref: 'OWASP A05/A06 · validation entrée', source: 'src/app/App.tsx', match: 'rejects invalid listing data before calling the save callback', kind: 'SIMULÉ', limit: 'Validation frontend seulement; aucune annonce réelle créée et validation Backend requise.' },
];

for (const item of evidence) {
  if (item.match && !tests.some((test) => test.name.includes(item.match) && test.status === 'passed')) {
    throw new Error(`La preuve ${item.id} ne correspond pas à un test passé dans le rapport Vitest.`);
  }
}
const pendingEvidence = [];
for (const item of evidence) {
  try { await access(path.join(screenshotDir, item.file)); }
  catch (error) { if (error?.code !== 'ENOENT') throw error; pendingEvidence.push(item); }
}
if (audit.metadata?.vulnerabilities?.total !== 0) throw new Error('npm audit ne rapporte pas zéro vulnérabilité; capture interrompue.');

await mkdir(screenshotDir, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  for (const item of pendingEvidence) {
    const selected = item.match ? tests.find((test) => test.name.includes(item.match) && test.status === 'passed') : null;
    const auditText = item.match ? `${selected.file}\n${selected.name}\nRésultat Vitest : ${selected.status}` : 'Commande : npm.cmd audit --audit-level=moderate --json\nRésultat réel : exit 0; 0 vulnérabilité (0 low, 0 moderate, 0 high, 0 critical).';
    const mode = item.kind === 'SIMULÉ' ? 'Fixture / mock — comportement frontend seulement' : 'Exécution réelle locale — périmètre indiqué ci-dessous';
    const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><title>${item.id} ${item.title}</title><style>body{margin:0;background:#f3f6fa;color:#14243b;font:18px/1.5 Segoe UI,Arial,sans-serif;padding:64px}.sheet{max-width:1160px;margin:auto;background:white;border:1px solid #d7e0ec;border-radius:18px;padding:48px;box-shadow:0 18px 50px #14243b18}.top{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #d7e0ec;padding-bottom:20px}.brand{color:#174ea6;font-weight:800;font-size:24px}.tag{background:${item.kind === 'SIMULÉ' ? '#fff0cd' : '#e2f3ed'};padding:8px 14px;border-radius:20px;font-weight:700;font-size:14px}.id{margin-top:34px;color:#174ea6;font-weight:700;letter-spacing:.12em}h1{font-size:38px;line-height:1.15;margin:10px 0 6px}.ref{color:#5c6a7d}.box{background:#f3f6fa;border-left:5px solid #174ea6;padding:22px;margin:26px 0;white-space:pre-wrap;overflow-wrap:anywhere;font:15px/1.55 ui-monospace,Consolas,monospace}.limit{padding:18px;background:#fff8e8;border-radius:10px}.foot{margin-top:34px;font-size:13px;color:#59677b}</style><body><main class="sheet"><div class="top"><div class="brand">Evidence technique · Marketplace Web</div><div class="tag">${item.kind}</div></div><div class="id">SEC_${item.id} · ${item.ref}</div><h1>${item.title}</h1><p>Source examinée : <code>${item.source}</code></p><div class="box">${auditText.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')}</div><p class="limit"><strong>Portée et limite :</strong> ${item.limit}</p><p>Mode de preuve : ${mode}</p><div class="foot">Capture de rapport technique générée à partir du résultat d’exécution conservé sous docs/security-evidence/reports/. Ce document n’est pas une capture d’écran du site marchand.</div></main></body></html>`;
    await page.setContent(html, { waitUntil: 'load' });
    await page.screenshot({ path: path.join(screenshotDir, item.file), fullPage: true });
  }
} finally {
  await browser.close();
}
console.log(`Created ${pendingEvidence.length} new technical evidence screenshots in ${path.relative(root, screenshotDir)}; existing files were preserved.`);
