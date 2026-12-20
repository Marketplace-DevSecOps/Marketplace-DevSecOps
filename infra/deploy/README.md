# Déploiement sur l'instance (tâche I6)

Rien de ce dossier n'a été exécuté sur AWS. Les scripts sont validés statiquement (shellcheck, `docker compose config`, `caddy validate`, `terraform validate`).

| Fichier | Rôle |
|---|---|
| `docker-compose.aws.yml` | Pile : Caddy (seul port publié : 80), backend, PostgreSQL 16 (volume nommé, réseau interne, aucun port publié), web (profil `web`, optionnel), job `migrate` (profil `migrate`) |
| `Caddyfile.web` / `Caddyfile.api` | Proxy avec ou sans client web. `/api/*` et `/socket.io/*` vont au backend |
| `deploy.sh` | Exécuté sur l'instance par le document SSM : login ECR, pull, `prisma migrate deploy` (identifiants propriétaire), rôle applicatif, `compose up --wait`, attente de santé, rollback |
| `smoke-test.sh` | Fumée via l'URL CloudFront (runner CI) : santé, en-tête HSTS, inscription, connexion, produit, assistant |
| `create-test-user.sh` | Crée l'utilisateur fictif du scan ZAP (identifiants masqués, écrits dans `OUT_FILE`) |

## Comment les fichiers arrivent sur l'instance

Le document SSM `marketplace-staging-deploy` (`infra/main/ecr_oidc.tf`) embarque `deploy.sh`, le compose et les Caddyfile en base64. Son étape 1 les écrit dans `/opt/marketplace`, l'étape 2 lance `deploy.sh "<ImageTag>"`. Le rôle CI ne peut exécuter que ce document, avec un seul paramètre validé par motif. Modifier un fichier de ce dossier exige donc un `terraform apply` (mise à jour du document).

## Contrat avec le workflow W1

Tags dans le dépôt ECR `marketplace-backend` (IMMUABLES) pour un SHA `<sha>` :

- `<sha>` : image backend, cible `runtime` de `backend/dockerfile` (obligatoire).
- `migrate-<sha>` : `infra/deploy/migrate.Dockerfile` construit sur la cible `ci` du même dockerfile (Prisma, les migrations et `prisma/sql/app-role.sql`), sans le npm fourni par l'image Node (son `tar` imbriqué portait 22 CVE HIGH). Point d'entrée : la CLI Prisma lancée par `node`. Obligatoire hors rollback.
- `web-<sha>` : image `web/Dockerfile`, construite avec `VITE_API_BASE_URL=<URL CloudFront>/api/v1` (optionnel : sinon le proxy sert une page texte).

`ImageTag` peut aussi valoir `status` (affiche `current=` et `previous=`, pour enregistrer le tag précédent avant le déploiement) ou `rollback` (redéploie le tag précédent sans migration). Un échec de déploiement ou de santé déclenche un retour automatique vers le tag courant, puis le script se termine en erreur pour que la CI voie l'échec.

Les migrations sont en avant seulement : un rollback ne les annule pas.

## Paramètres SSM lus par `deploy.sh`

`DB_OWNER_PASSWORD`, `DB_APP_PASSWORD`, `JWT_ACCESS_SECRET` (SecureString, créés en I2), `PUBLIC_URL` (String, créé en I6, valeur = URL CloudFront), `GEMINI_API_KEY` (facultatif : s'il existe, `ASSISTANT_MODE=provider`, sinon `mock`). Images produits (String, créés par `infra/main/media.tf`, facultatifs) : `MEDIA_BUCKET`, `MEDIA_PUBLIC_BASE_URL` (origine CloudFront, sans `/media`), `MEDIA_UPLOAD_ORIGIN` (point d'accès S3 régional). `deploy.sh` passe `MEDIA_BUCKET`, `MEDIA_PUBLIC_BASE_URL` et `AWS_REGION` au backend, et `MEDIA_UPLOAD_ORIGIN` au conteneur web (ajouté à `connect-src` de la CSP). Sans les deux premiers, les routes d'images répondent 503 et le déploiement continue.

## Contrôle du contrat d'environnement du backend

Comparaison avec `backend/src/infrastructure/config.ts` (schéma zod) :

| Variable | Valeur posée | Verdict |
|---|---|---|
| `NODE_ENV` | `production` | conforme |
| `PORT` | `3000` | conforme |
| `LOG_LEVEL` | `info` | conforme |
| `CORS_ORIGINS` | `PUBLIC_URL` (`https://<id>.cloudfront.net`) | conforme : origine exacte, sans slash final ni joker |
| `TRUST_PROXY` | `2` | conforme à la garde de production : valeur explicite, ni `true`, ni sous-réseau large, au plus 3 sauts. Deux sauts : le proxy Caddy et CloudFront ; avec `X-Forwarded-For` conservé par Caddy, `req.ip` est l'adresse que CloudFront a vue |
| `BODY_LIMIT` | `64kb` | conforme (maximum autorisé) |
| `DATABASE_URL` | `postgresql://marketplace_app:…@db:5432/marketplace` | conforme (rôle applicatif sans DDL) |
| `DATABASE_URL_TEST` | non posée | conforme (exigée seulement si `NODE_ENV=test`) |
| `JWT_ACCESS_SECRET` | 64 caractères alphanumériques aléatoires | conforme (≥ 32, sans marqueur `change-me` / `test-only`) |
| `JWT_ISSUER`, `JWT_AUDIENCE` | valeurs par défaut explicites | conforme |
| `ASSISTANT_MODE`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `ASSISTANT_TIMEOUT_MS` | `mock` (ou `provider` si la clé existe), clé vide si absente, `8000` | conforme : `parseConfig` traite la chaîne vide comme non définie |
| `QUOTA_MULTIPLIER` | `50` (défaut du compose de staging ; `1` par défaut dans le backend) | **risque accepté, staging uniquement** : les quotas anti-abus (connexion, inscription, recherche, messages, assistant) sont multipliés par 50 pour que le scan actif ZAP ne reçoive pas de 429. Le déploiement reste protégé par WAF (règle de débit) et par le groupe de sécurité limité à CloudFront. Pour la production, laisser `1` |
| `DATABASE_URL_MIGRATE` | uniquement dans le job `migrate` | hors schéma de l'application (lu par `prisma.config.ts`) |

Vérification exécutée : `parseConfig` appelé avec ce jeu de variables renvoie une configuration valide (`TRUST_PROXY=2`, CORS exact, clé Gemini absente). Le même appel avec `TRUST_PROXY=true` en production est refusé (`ConfigError`).

## Limites connues

- `backend/dockerfile` ne copie que la migration `20261124171536_init` : une nouvelle migration doit y être ajoutée (fichier d'Abdelilah/Mohamed) pour apparaître dans l'image `migrate-<sha>`.
- Le seed de développement refuse `NODE_ENV=production` : `deploy.sh` insère donc 3 catégories fictives (`Electronique`, `Maison`, `Livres`) pour que le test de fumée puisse créer un produit.
- `trusted_proxies 0.0.0.0/0` dans Caddy est acceptable uniquement parce que le groupe de sécurité n'admet que la liste de préfixes CloudFront. L'en-tête secret `X-Origin-Verify` reste un suivi.
- Images `caddy:2.10-alpine` et `postgres:16-alpine` épinglées par tag, pas par digest.
- Le pilote `awslogs` utilise le rôle d'instance (hop limit IMDS = 2) ; les journaux vont dans `/marketplace/staging/app` (14 jours).
