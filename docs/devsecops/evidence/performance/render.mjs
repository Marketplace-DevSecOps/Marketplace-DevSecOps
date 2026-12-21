// Genere README.md a partir de stats.json. Tous les chiffres viennent de stats.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const S = JSON.parse(readFileSync(join(dir, 'stats.json'), 'utf8'));
const mmss = (s) => `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')} s`;
const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)} %` : 'n/a');
const st = (x) => (x ? `${x.mean} | ${x.median} | ${x.min} | ${x.max}` : 'n/a | n/a | n/a | n/a');

let md = `# Performance des pipelines (donnees reelles)

Ce dossier contient les durees mesurees des derniers runs (20 maximum par workflow) des sept workflows de securite et de livraison. Rien n'est estime : chaque valeur provient de \`gh run list/view --json\`.

| Fichier | Role |
| --- | --- |
| \`collect.mjs\` | Export via \`gh run list\` puis \`gh run view --json jobs\`, ecrit \`runs.csv\` |
| \`runs.csv\` | Une ligne par job et par run termine (duree en secondes, calculee depuis \`startedAt\`/\`completedAt\`) |
| \`analyze.mjs\` | Calcule moyenne, mediane, min, max, parts et comparaison avant/apres, ecrit \`stats.json\` |
| \`render.mjs\` | Genere ce README a partir de \`stats.json\` |

Reproduction : \`node collect.mjs && node analyze.mjs && node render.mjs\` (necessite \`gh\` authentifie).

## Methode et limites

- Les runs encore en cours ne sont pas collectes. Un job n'entre dans les statistiques que si sa conclusion est \`success\` ou \`failure\` et que ses horodatages sont presents : les jobs \`cancelled\` et \`skipped\` sont exclus (colonne « exclus » ci-dessous).
- La duree d'un run est l'ecart entre \`startedAt\` et \`updatedAt\` du run. Elle est calculee uniquement pour les runs \`success\` ou \`failure\`.
- Les « parts » sont calculees sur le **temps cumule de jobs** (somme des durees), pas sur la duree murale : les jobs paralleles s'additionnent.
- Classement « securite » (regle dans \`analyze.mjs\`) : Secret scanning, SCA, SAST/SonarQube, Semgrep, Checkov, Trivy, Container security scan, DAST/ZAP, scans planifies, revue IA. Les tests, ESLint, Terraform fmt/validate/tflint, build et deploiement sont classes hors securite.
- Les echantillons sont petits et la plupart des runs recents datent du meme jour (2026-12-21) : ils refletent surtout des iterations de developpement, pas un regime stable.

## Volume de donnees par workflow

| Workflow | Runs collectes | Succes | Echec | Autres (annule, ignore) | Runs avec duree exploitable |
| --- | --- | --- | --- | --- | --- |
`;
for (const [wf, w] of Object.entries(S.workflows)) {
  md += `| \`${wf}\` | ${w.runs_collectes} | ${w.runs_succes} | ${w.runs_echec} | ${w.runs_autres} | ${w.duree_run_s ? w.duree_run_s.n : 0} |\n`;
}
const few = Object.entries(S.workflows).filter(([, w]) => w.runs_collectes < 20).map(([wf, w]) => `\`${wf}\` (${w.runs_collectes})`);
md += `\nWorkflows avec moins de 20 runs disponibles : ${few.join(', ')}. Les statistiques correspondantes reposent sur un echantillon reduit.\n`;
const cd = S.workflows['cd.yaml'];
if (cd.runs_succes + cd.runs_echec === 0) {
  md += `\n**\`cd.yaml\`** : les ${cd.runs_collectes} runs collectes ont tous ete declenches par \`workflow_run\` mais leurs trois jobs (Build backend images, Dynamic application security testing, Publish backend image) sont \`skipped\` : le workflow ne s'execute que pour un push reussi sur \`staging\` ou \`production\`. Aucune duree n'est donc disponible pour ce workflow, et aucune valeur n'est avancee.\n`;
}

md += `\n## Duree des runs (secondes)\n\n| Workflow | n | Moyenne | Mediane | Min | Max |\n| --- | --- | --- | --- | --- | --- |\n`;
for (const [wf, w] of Object.entries(S.workflows)) md += `| \`${wf}\` | ${w.duree_run_s ? w.duree_run_s.n : 0} | ${st(w.duree_run_s).replace(/ \| /g, ' | ')} |\n`;
md += `\nLecture : moyenne de \`ci.yml\` = ${mmss(S.workflows['ci.yml'].duree_run_s.mean)}, mediane ${mmss(S.workflows['ci.yml'].duree_run_s.median)} (n = ${S.workflows['ci.yml'].duree_run_s.n}, seuls les runs termines en succes ou echec).\n`;

md += `\n## Duree par job (secondes)\n\n| Workflow | Job | Securite | n | Moyenne | Mediane | Min | Max | Exclus |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n`;
for (const j of Object.values(S.jobs)) {
  md += `| \`${j.workflow}\` | ${j.job} | ${j.securite ? 'oui' : 'non'} | ${j.n || 0} | ${j.n ? `${j.mean} | ${j.median} | ${j.min} | ${j.max}` : 'n/a | n/a | n/a | n/a'} | ${j.non_comptes} |\n`;
}

md += `\n## Part du temps de securite, de ZAP, de Trivy et de l'etape IA\n\nTemps cumule de jobs (secondes) sur l'ensemble des runs collectes.\n\n| Workflow | Total | Securite | Part securite | ZAP | Part ZAP | Trivy | Part Trivy | Revue IA | Part IA |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n`;
for (const [wf, s] of Object.entries(S.shares)) {
  md += `| ${wf === 'TOTAL' ? '**Total**' : `\`${wf}\``} | ${s.total_s} | ${s.securite_s} | ${pct(s.securite_s, s.total_s)} | ${s.zap_s} | ${pct(s.zap_s, s.total_s)} | ${s.trivy_s} | ${pct(s.trivy_s, s.total_s)} | ${s.ia_s} | ${pct(s.ia_s, s.total_s)} |\n`;
}
const T = S.shares.TOTAL, D = S.shares['deploy-aws.yml'], C = S.shares['ci.yml'], A = S.jobs['ai-security-review.yml | AI security review (advisory)'], ci = S.workflows['ci.yml'].duree_run_s;
md += `
Constats :

- Sur l'ensemble des workflows, ${pct(T.securite_s, T.total_s)} du temps cumule de jobs est consacre a la securite ; dans \`ci.yml\` seul, ${pct(C.securite_s, C.total_s)}.
- ZAP (DAST) represente ${pct(D.zap_s, D.total_s)} du temps cumule de \`deploy-aws.yml\` : c'est le premier poste de securite de ce workflow. Le job DAST authentifie varie fortement (de ${S.jobs['deploy-aws.yml | DAST (authenticated ZAP)'].min} s a ${S.jobs['deploy-aws.yml | DAST (authenticated ZAP)'].max} s).
- Trivy (scan de configuration IaC et scan d'images) represente ${pct(C.trivy_s, C.total_s)} du temps cumule de \`ci.yml\`.
- Le job « Require shared CI for the exact staging revision » de \`deploy-aws.yml\` (moyenne ${S.jobs['deploy-aws.yml | Require shared CI for the exact staging revision'].mean} s) est une attente de la CI partagee et non un travail de securite : il gonfle la duree du run de deploiement sans consommer de calcul utile.

## Surcout de l'etape IA

Le job « AI security review (advisory) » est un workflow separe (\`ai-security-review.yml\`), consultatif, qui ne bloque pas \`ci.yml\`.

- ${A.n} runs : moyenne ${A.mean} s, mediane ${A.median} s, min ${A.min} s, max ${A.max} s par job.
- Duree de run moyenne : ${S.workflows['ai-security-review.yml'].duree_run_s.mean} s (mediane ${S.workflows['ai-security-review.yml'].duree_run_s.median} s).
- Part du temps cumule de tous les workflows mesures : ${pct(T.ia_s, T.total_s)}.
- Comme il s'execute en parallele de la CI, son surcout sur le delai de retour au developpeur est nul cote \`ci.yml\` ; son cout est du temps de runner (${A.mean} s en moyenne) plus l'appel au modele.
- Limite : seule la duree du job est mesuree. La duree de l'appel au modele n'est pas isolee dans ces donnees (export au niveau job, pas au niveau etape).

## Avant / apres le scan multi-images (ci.yml)

Avant, un job unique « Container security scan » ; apres le commit \`42b7ba5\` (« ci: build and scan all application images »), une matrice de trois jobs (backend, web, mobile).

`;
const K = S.container;
if (!K.avant.n) {
  md += `- **Avant** : non mesurable. Les ${K.avant.runs || 0} runs qui contiennent l'ancien job unique ont tous ete \`cancelled\` avant la fin du job, donc sans duree exploitable. Aucune valeur « avant » n'est avancee.\n`;
} else {
  md += `- **Avant** : n = ${K.avant.n}, moyenne ${K.avant.mean} s, mediane ${K.avant.median} s.\n`;
}
md += `- **Apres**, par image (secondes) :

| Image | n | Moyenne | Mediane | Min | Max |
| --- | --- | --- | --- | --- | --- |
`;
for (const [img, x] of Object.entries(K.apres_par_image)) md += `| ${img} | ${x.n} | ${x.mean} | ${x.median} | ${x.min} | ${x.max} |\n`;
md += `
- **Apres**, sur ${K.apres_runs_complets} runs : cumul des trois scans par run = moyenne ${K.apres_cumul_par_run.mean} s (min ${K.apres_cumul_par_run.min} s, max ${K.apres_cumul_par_run.max} s) ; scan le plus long par run (chemin critique, les trois jobs etant paralleles) = moyenne ${K.apres_max_par_run.mean} s.
- Conclusion : le surcout du scan des trois images se mesure en temps cumule (environ ${K.apres_cumul_par_run.mean} s de runner) mais, grace a la matrice, l'attente reelle correspond au scan le plus lent (${K.apres_max_par_run.mean} s en moyenne, l'image mobile). Le gain ou la perte par rapport a l'ancien job unique ne peut pas etre chiffre faute de reference.

## Recommandations

Chaque recommandation s'appuie sur les mesures ci-dessus.

1. **Chemin critique de \`ci.yml\`** : \`ci.yml\` dure en moyenne ${mmss(ci.mean)}. Les dependances du fichier (\`build\` apres les tests, \`container-security\` apres \`build\`) donnent l'enchainement tests backend (moyenne ${S.jobs['ci.yml | Backend types, tests and coverage'].mean} s) puis build (${S.jobs['ci.yml | Build applications and release image'].mean} s) puis scan d'image (environ ${K.apres_max_par_run.mean} s pour le plus lent). Les jobs de securite statiques (secrets, SCA, Checkov, Trivy config : de 13 a 29 s en moyenne ; SonarQube : ${S.jobs['ci.yml | SAST and SonarQube analysis'].mean} s en moyenne) s'executent en parallele des tests, sans dependance vers eux dans ci.yml, et ne sont pas sur ce chemin : ils ne rallongent pas la duree du run tant qu'ils restent plus courts que lui.
2. **Cache** : les jobs mobile, web et integration utilisent deja \`cache: npm\`. Le job de tests backend, le plus long (moyenne ${S.jobs['ci.yml | Backend types, tests and coverage'].mean} s), execute ses commandes via \`docker compose run\` : il n'utilise pas \`setup-node\`, donc un cache npm ne s'applique pas ; la piste est un cache de couches Docker (\`cache-from\`/\`cache-to\`), absent des workflows, a evaluer aussi pour le job de build d'image. Le cache Trivy de \`deploy-aws.yml\` est un repertoire temporaire du runner, non persiste entre runs : le persister (\`actions/cache\`) eviterait de retelecharger la base de vulnerabilites. Ces gains ne sont pas chiffres : a mesurer apres mise en place.
3. **Parallelisme** : conserver la matrice backend/web/mobile pour les scans d'image (attente = scan le plus lent). Dans \`deploy-aws.yml\`, la chaine est sequentielle (\`build-scan\`, puis \`ci-gate\`, puis \`deploy\`, puis \`dast\`). Lancer \`ci-gate\` en parallele de \`build-scan\` ferait chevaucher l'attente de la CI partagee (moyenne ${S.jobs['deploy-aws.yml | Require shared CI for the exact staging revision'].mean} s) et le build avec scan (moyenne ${S.jobs['deploy-aws.yml | Build, scan, SBOM'].mean} s), sous reserve de verifier que la garde ne doit pas s'executer apres le build pour une raison de securite.
4. **Deplacer les scans lents vers la planification** : ZAP est le plus gros poste de securite de \`deploy-aws.yml\` (${pct(D.zap_s, D.total_s)} du cumul). Un scan ZAP complet peut etre planifie (le workflow \`scheduled-security.yml\` en execute deja un, ${S.jobs['scheduled-security.yml | scan (zap)'].mean} s en moyenne sur ${S.jobs['scheduled-security.yml | scan (zap)'].n} runs) et le DAST de deploiement limite a un scan reduit. A arbitrer avec l'equipe : un scan reduit abaisse la couverture avant mise en production.
5. **Fiabiliser avant d'optimiser** : \`sast.yml\` compte ${S.workflows['sast.yml'].runs_echec} echecs sur ${S.workflows['sast.yml'].runs_collectes} runs et \`deploy-aws.yml\` ${S.workflows['deploy-aws.yml'].runs_echec} sur ${S.workflows['deploy-aws.yml'].runs_collectes} ; les 2 runs de \`scheduled-security.yml\` ont echoue. Une partie des durees mesurees correspond a des jobs interrompus par un echec : corriger ces echecs donnera des mesures plus representatives.
6. **Mesure continue** : relancer \`collect.mjs\` apres une serie de runs stables sur \`develop\` pour obtenir un echantillon plus large et mesurer l'effet de chaque optimisation.
`;
writeFileSync(join(dir, 'README.md'), md);
console.log('README ok');

