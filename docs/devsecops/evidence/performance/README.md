# Performance des pipelines (donnees reelles)

Ce dossier contient les durees mesurees des derniers runs (20 maximum par workflow) des sept workflows de securite et de livraison. Rien n'est estime : chaque valeur provient de `gh run list/view --json`.

| Fichier | Role |
| --- | --- |
| `collect.mjs` | Export via `gh run list` puis `gh run view --json jobs`, ecrit `runs.csv` |
| `runs.csv` | Une ligne par job et par run termine (duree en secondes, calculee depuis `startedAt`/`completedAt`) |
| `analyze.mjs` | Calcule moyenne, mediane, min, max, parts et comparaison avant/apres, ecrit `stats.json` |
| `render.mjs` | Genere ce README a partir de `stats.json` |

Reproduction : `node collect.mjs && node analyze.mjs && node render.mjs` (necessite `gh` authentifie).

## Methode et limites

- Les runs encore en cours ne sont pas collectes. Un job n'entre dans les statistiques que si sa conclusion est `success` ou `failure` et que ses horodatages sont presents : les jobs `cancelled` et `skipped` sont exclus (colonne « exclus » ci-dessous).
- La duree d'un run est l'ecart entre `startedAt` et `updatedAt` du run. Elle est calculee uniquement pour les runs `success` ou `failure`.
- Les « parts » sont calculees sur le **temps cumule de jobs** (somme des durees), pas sur la duree murale : les jobs paralleles s'additionnent.
- Classement « securite » (regle dans `analyze.mjs`) : Secret scanning, SCA, SAST/SonarQube, Semgrep, Checkov, Trivy, Container security scan, DAST/ZAP, scans planifies, revue IA. Les tests, ESLint, Terraform fmt/validate/tflint, build et deploiement sont classes hors securite.
- Les echantillons sont petits et la plupart des runs recents datent du meme jour (2026-12-21) : ils refletent surtout des iterations de developpement, pas un regime stable.

## Volume de donnees par workflow

| Workflow | Runs collectes | Succes | Echec | Autres (annule, ignore) | Runs avec duree exploitable |
| --- | --- | --- | --- | --- | --- |
| `ci.yml` | 19 | 5 | 3 | 11 | 8 |
| `sast.yml` | 20 | 12 | 8 | 0 | 20 |
| `iac-security.yml` | 20 | 20 | 0 | 0 | 20 |
| `deploy-aws.yml` | 8 | 3 | 5 | 0 | 8 |
| `cd.yaml` | 20 | 0 | 0 | 20 | 0 |
| `scheduled-security.yml` | 2 | 0 | 2 | 0 | 2 |
| `ai-security-review.yml` | 13 | 13 | 0 | 0 | 13 |

Workflows avec moins de 20 runs disponibles : `ci.yml` (19), `deploy-aws.yml` (8), `scheduled-security.yml` (2), `ai-security-review.yml` (13). Les statistiques correspondantes reposent sur un echantillon reduit.

**`cd.yaml`** : les 20 runs collectes ont tous ete declenches par `workflow_run` mais leurs trois jobs (Build backend images, Dynamic application security testing, Publish backend image) sont `skipped` : le workflow ne s'execute que pour un push reussi sur `staging` ou `production`. Aucune duree n'est donc disponible pour ce workflow, et aucune valeur n'est avancee.

## Duree des runs (secondes)

| Workflow | n | Moyenne | Mediane | Min | Max |
| --- | --- | --- | --- | --- | --- |
| `ci.yml` | 8 | 550 | 551 | 490 | 606 |
| `sast.yml` | 20 | 43 | 43 | 36 | 53 |
| `iac-security.yml` | 20 | 37 | 35 | 29 | 50 |
| `deploy-aws.yml` | 8 | 647 | 692 | 140 | 1199 |
| `cd.yaml` | 0 | n/a | n/a | n/a | n/a |
| `scheduled-security.yml` | 2 | 60 | 60 | 54 | 65 |
| `ai-security-review.yml` | 13 | 43 | 41 | 34 | 66 |

Lecture : moyenne de `ci.yml` = 9 min 10 s, mediane 9 min 11 s (n = 8, seuls les runs termines en succes ou echec).

## Duree par job (secondes)

| Workflow | Job | Securite | n | Moyenne | Mediane | Min | Max | Exclus |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `ci.yml` | Offline operational scripts and coverage | non | 19 | 36 | 38 | 21 | 53 | 0 |
| `ci.yml` | Web tests and coverage | non | 19 | 20 | 19 | 15 | 27 | 0 |
| `ci.yml` | SCA - backend | oui | 19 | 17 | 16 | 13 | 21 | 0 |
| `ci.yml` | SCA - mobile | oui | 19 | 29 | 28 | 22 | 38 | 0 |
| `ci.yml` | Shared infrastructure security checks / Trivy config scan | oui | 19 | 23 | 23 | 19 | 27 | 0 |
| `ci.yml` | Shared infrastructure security checks / Terraform fmt, validate, tflint (bootstrap) | non | 19 | 19 | 19 | 16 | 22 | 0 |
| `ci.yml` | Shared infrastructure security checks / Checkov (soft fail) | oui | 19 | 22 | 22 | 17 | 29 | 0 |
| `ci.yml` | Backend types, tests and coverage | non | 13 | 268 | 280 | 205 | 296 | 6 |
| `ci.yml` | SCA - web | oui | 19 | 14 | 13 | 8 | 20 | 0 |
| `ci.yml` | Shared infrastructure security checks / Terraform fmt, validate, tflint (main) | non | 19 | 21 | 21 | 14 | 24 | 0 |
| `ci.yml` | Mobile types, tests and coverage | non | 17 | 64 | 64 | 47 | 79 | 2 |
| `ci.yml` | Secret scanning | oui | 19 | 13 | 13 | 10 | 18 | 0 |
| `ci.yml` | Shared Web-mobile-backend protocol integration | non | 12 | 71 | 73 | 57 | 83 | 7 |
| `ci.yml` | Build applications and release image | non | 10 | 174 | 171 | 145 | 218 | 9 |
| `ci.yml` | SAST and SonarQube analysis | oui | 11 | 100 | 110 | 36 | 164 | 8 |
| `ci.yml` | Container security scan (backend, marketplace-backend:release) | oui | 8 | 55 | 56 | 43 | 66 | 2 |
| `ci.yml` | Container security scan (mobile, marketplace-mobile:release) | oui | 8 | 68 | 67 | 60 | 86 | 2 |
| `ci.yml` | Container security scan (web, marketplace-web:release) | oui | 8 | 50 | 49 | 39 | 64 | 2 |
| `ci.yml` | Container security scan | oui | 0 | n/a | n/a | n/a | n/a | 9 |
| `sast.yml` | Semgrep ERROR | oui | 20 | 33 | 32 | 28 | 40 | 0 |
| `sast.yml` | ESLint backend et web | non | 20 | 21 | 21 | 11 | 29 | 0 |
| `iac-security.yml` | Terraform fmt, validate, tflint (main) | non | 20 | 20 | 21 | 15 | 23 | 0 |
| `iac-security.yml` | Checkov (soft fail) | oui | 20 | 21 | 21 | 17 | 27 | 0 |
| `iac-security.yml` | Trivy config scan | oui | 20 | 22 | 22 | 18 | 26 | 0 |
| `iac-security.yml` | Terraform fmt, validate, tflint (bootstrap) | non | 20 | 20 | 21 | 15 | 23 | 0 |
| `deploy-aws.yml` | Build, scan, SBOM | non | 8 | 142 | 143 | 125 | 160 | 0 |
| `deploy-aws.yml` | Require shared CI for the exact staging revision | non | 7 | 329 | 375 | 133 | 381 | 1 |
| `deploy-aws.yml` | Push to ECR and deploy | non | 6 | 175 | 174 | 155 | 195 | 2 |
| `deploy-aws.yml` | DAST (authenticated ZAP) | oui | 6 | 281 | 265 | 12 | 652 | 2 |
| `cd.yaml` | Build backend images | non | 0 | n/a | n/a | n/a | n/a | 20 |
| `cd.yaml` | Publish backend image | non | 0 | n/a | n/a | n/a | n/a | 20 |
| `cd.yaml` | Dynamic application security testing | non | 0 | n/a | n/a | n/a | n/a | 20 |
| `scheduled-security.yml` | scan (zap) | oui | 2 | 50 | 50 | 44 | 55 | 0 |
| `scheduled-security.yml` | scan (trivy) | oui | 2 | 25 | 25 | 17 | 32 | 0 |
| `scheduled-security.yml` | scan (npm) | oui | 2 | 17 | 17 | 16 | 18 | 0 |
| `ai-security-review.yml` | AI security review (advisory) | oui | 13 | 33 | 31 | 27 | 46 | 0 |

## Part du temps de securite, de ZAP, de Trivy et de l'etape IA

Temps cumule de jobs (secondes) sur l'ensemble des runs collectes.

| Workflow | Total | Securite | Part securite | ZAP | Part ZAP | Trivy | Part Trivy | Revue IA | Part IA |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `ci.yml` | 13692 | 4723 | 34.5 % | 0 | 0.0 % | 1821 | 13.3 % | 0 | 0.0 % |
| `sast.yml` | 1081 | 657 | 60.8 % | 0 | 0.0 % | 0 | 0.0 % | 0 | 0.0 % |
| `iac-security.yml` | 1656 | 861 | 52.0 % | 0 | 0.0 % | 436 | 26.3 % | 0 | 0.0 % |
| `deploy-aws.yml` | 6172 | 1687 | 27.3 % | 1687 | 27.3 % | 0 | 0.0 % | 0 | 0.0 % |
| `cd.yaml` | 0 | 0 | n/a | 0 | n/a | 0 | n/a | 0 | n/a |
| `scheduled-security.yml` | 182 | 182 | 100.0 % | 99 | 54.4 % | 49 | 26.9 % | 0 | 0.0 % |
| `ai-security-review.yml` | 430 | 430 | 100.0 % | 0 | 0.0 % | 0 | 0.0 % | 430 | 100.0 % |
| **Total** | 23213 | 8540 | 36.8 % | 1786 | 7.7 % | 2306 | 9.9 % | 430 | 1.9 % |

Constats :

- Sur l'ensemble des workflows, 36.8 % du temps cumule de jobs est consacre a la securite ; dans `ci.yml` seul, 34.5 %.
- ZAP (DAST) represente 27.3 % du temps cumule de `deploy-aws.yml` : c'est le premier poste de securite de ce workflow. Le job DAST authentifie varie fortement (de 12 s a 652 s).
- Trivy (scan de configuration IaC et scan d'images) represente 13.3 % du temps cumule de `ci.yml`.
- Le job « Require shared CI for the exact staging revision » de `deploy-aws.yml` (moyenne 329 s) est une attente de la CI partagee et non un travail de securite : il gonfle la duree du run de deploiement sans consommer de calcul utile.

## Surcout de l'etape IA

Le job « AI security review (advisory) » est un workflow separe (`ai-security-review.yml`), consultatif, qui ne bloque pas `ci.yml`.

- 13 runs : moyenne 33 s, mediane 31 s, min 27 s, max 46 s par job.
- Duree de run moyenne : 43 s (mediane 41 s).
- Part du temps cumule de tous les workflows mesures : 1.9 %.
- Comme il s'execute en parallele de la CI, son surcout sur le delai de retour au developpeur est nul cote `ci.yml` ; son cout est du temps de runner (33 s en moyenne) plus l'appel au modele.
- Limite : seule la duree du job est mesuree. La duree de l'appel au modele n'est pas isolee dans ces donnees (export au niveau job, pas au niveau etape).

## Avant / apres le scan multi-images (ci.yml)

Avant, un job unique « Container security scan » ; apres le commit `42b7ba5` (« ci: build and scan all application images »), une matrice de trois jobs (backend, web, mobile).

- **Avant** : non mesurable. Les 9 runs qui contiennent l'ancien job unique ont tous ete `cancelled` avant la fin du job, donc sans duree exploitable. Aucune valeur « avant » n'est avancee.
- **Apres**, par image (secondes) :

| Image | n | Moyenne | Mediane | Min | Max |
| --- | --- | --- | --- | --- | --- |
| backend | 8 | 55 | 56 | 43 | 66 |
| web | 8 | 50 | 49 | 39 | 64 |
| mobile | 8 | 68 | 67 | 60 | 86 |

- **Apres**, sur 8 runs : cumul des trois scans par run = moyenne 174 s (min 162 s, max 197 s) ; scan le plus long par run (chemin critique, les trois jobs etant paralleles) = moyenne 68 s.
- Conclusion : le surcout du scan des trois images se mesure en temps cumule (environ 174 s de runner) mais, grace a la matrice, l'attente reelle correspond au scan le plus lent (68 s en moyenne, l'image mobile). Le gain ou la perte par rapport a l'ancien job unique ne peut pas etre chiffre faute de reference.

## Recommandations

Chaque recommandation s'appuie sur les mesures ci-dessus.

1. **Chemin critique de `ci.yml`** : `ci.yml` dure en moyenne 9 min 10 s. Les dependances du fichier (`build` apres les tests, `container-security` apres `build`) donnent l'enchainement tests backend (moyenne 268 s) puis build (174 s) puis scan d'image (environ 68 s pour le plus lent). Les jobs de securite statiques (secrets, SCA, Checkov, Trivy config : de 13 a 29 s en moyenne ; SonarQube : 100 s en moyenne) s'executent en parallele des tests, sans dependance vers eux dans ci.yml, et ne sont pas sur ce chemin : ils ne rallongent pas la duree du run tant qu'ils restent plus courts que lui.
2. **Cache** : les jobs mobile, web et integration utilisent deja `cache: npm`. Le job de tests backend, le plus long (moyenne 268 s), execute ses commandes via `docker compose run` : il n'utilise pas `setup-node`, donc un cache npm ne s'applique pas ; la piste est un cache de couches Docker (`cache-from`/`cache-to`), absent des workflows, a evaluer aussi pour le job de build d'image. Le cache Trivy de `deploy-aws.yml` est un repertoire temporaire du runner, non persiste entre runs : le persister (`actions/cache`) eviterait de retelecharger la base de vulnerabilites. Ces gains ne sont pas chiffres : a mesurer apres mise en place.
3. **Parallelisme** : conserver la matrice backend/web/mobile pour les scans d'image (attente = scan le plus lent). Dans `deploy-aws.yml`, la chaine est sequentielle (`build-scan`, puis `ci-gate`, puis `deploy`, puis `dast`). Lancer `ci-gate` en parallele de `build-scan` ferait chevaucher l'attente de la CI partagee (moyenne 329 s) et le build avec scan (moyenne 142 s), sous reserve de verifier que la garde ne doit pas s'executer apres le build pour une raison de securite.
4. **Deplacer les scans lents vers la planification** : ZAP est le plus gros poste de securite de `deploy-aws.yml` (27.3 % du cumul). Un scan ZAP complet peut etre planifie (le workflow `scheduled-security.yml` en execute deja un, 50 s en moyenne sur 2 runs) et le DAST de deploiement limite a un scan reduit. A arbitrer avec l'equipe : un scan reduit abaisse la couverture avant mise en production.
5. **Fiabiliser avant d'optimiser** : `sast.yml` compte 8 echecs sur 20 runs et `deploy-aws.yml` 5 sur 8 ; les 2 runs de `scheduled-security.yml` ont echoue. Une partie des durees mesurees correspond a des jobs interrompus par un echec : corriger ces echecs donnera des mesures plus representatives.
6. **Mesure continue** : relancer `collect.mjs` apres une serie de runs stables sur `develop` pour obtenir un echantillon plus large et mesurer l'effet de chaque optimisation.
