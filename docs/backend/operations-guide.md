# Guide d'exploitation du backend

Ce guide décrit comment démarrer, configurer, diagnostiquer et arrêter l'API Marketplace en local. Chaque commande et chaque nom de variable a été relevé dans `backend/package.json`, `backend/.env.example`, `docker-compose.yml` et le code de `backend/src`. Aucune valeur secrète n'y figure : les variables sont citées par leur nom seulement.

Références : `docs/backend/db-roles.md` (rôles PostgreSQL), `docs/backend/api-conventions.md` (codes d'erreur, quotas), `docs/backend/security-register.md`.

## 1. Démarrage

Prérequis : Node.js 24 ou plus (`engines` de `backend/package.json`), Docker avec Compose.

### 1.1 Configuration

```powershell
Copy-Item backend/.env.example backend/.env
```

Éditer `backend/.env` (jamais commité). Remplacer au minimum `POSTGRES_PASSWORD`, `JWT_ACCESS_SECRET` et les mots de passe contenus dans les trois URL de base de données. Si le port 5432 ou 5433 est déjà pris sur la machine, changer `POSTGRES_PORT` / `POSTGRES_TEST_PORT` et les URL correspondantes.

Installer les dépendances (le script `postinstall` génère le client Prisma) :

```powershell
cd backend
npm ci
```

### 1.2 Bases de données

Depuis la racine du dépôt :

```powershell
docker compose --env-file backend/.env up -d --wait db-dev db-test
```

`db-dev` (base de développement, volume persistant) et `db-test` (base de test, en `tmpfs`, vidée à l'arrêt du conteneur) sont publiés sur `127.0.0.1` seulement. `--wait` attend le healthcheck `pg_isready`.

### 1.3 Migrations (rôle propriétaire)

Depuis `backend/` :

```powershell
npm run db:migrate:deploy
```

`prisma.config.ts` lit `DATABASE_URL_MIGRATE` (rôle propriétaire) et, à défaut, `DATABASE_URL`. L'API ne lit jamais `DATABASE_URL_MIGRATE` : ne pas la donner au processus de l'API dans un déploiement.

### 1.4 Rôle applicatif à privilèges minimaux

Après les migrations, et après chaque nouvelle migration, appliquer `backend/prisma/sql/app-role.sql` avec le rôle propriétaire. Le mot de passe est fourni en variable psql `app_password` et doit être identique à celui de `DATABASE_URL`. Commande complète et vérifications : `docs/backend/db-roles.md`. Le script est idempotent. Sans `app_password`, il s'arrête avant toute modification.

### 1.5 Lancer l'application

L'API utilise le rôle `marketplace_app` via `DATABASE_URL`.

Développement (rechargement automatique, `tsx watch`) :

```powershell
npm run dev
```

Exécution compilée :

```powershell
npm run build
npm start
```

Le serveur charge `.env` du répertoire courant (donc lancer depuis `backend/`), valide la configuration, puis écoute sur `PORT`. Une configuration invalide arrête le processus avec le code 1 et un message qui nomme la variable fautive sans afficher sa valeur.

Vérification : `GET /api/v1/health` répond `{"status":"ok"}`. C'est une sonde de vivacité : elle ne teste pas la base de données.

### 1.6 Données fictives

```powershell
npm run db:seed
```

Voir la section 8. Le seed utilise `DATABASE_URL` (opérations DML seulement) et refuse de s'exécuter hors d'une base locale dont le nom contient `dev` ou `test`.

## 2. Variables d'environnement

Noms uniquement. Source : `backend/src/infrastructure/config.ts` et `backend/.env.example`.

| Variable | Rôle | Obligatoire | Défaut / contrainte |
|---|---|---|---|
| `NODE_ENV` | Mode d'exécution | non | `development`; valeurs `development`, `test`, `production` |
| `PORT` | Port d'écoute | non | `3000`; entier de 1 à 65535 |
| `LOG_LEVEL` | Niveau de logs | non | `info`; `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent` |
| `CORS_ORIGINS` | Origines Web autorisées, séparées par des virgules | oui (peut être vide) | origines `http(s)` exactes, sans joker |
| `TRUST_PROXY` | Valeur Express `trust proxy` | oui | `false`, `true`, un nombre de sauts ou une liste d'adresses/sous-réseaux. En production : `true`, plus de 3 sauts et sous-réseaux plus larges que /8 (IPv4) ou /16 (IPv6) sont refusés |
| `BODY_LIMIT` | Taille maximale du corps JSON | non | `64kb`; ne peut qu'être abaissée |
| `DATABASE_URL` | Base de l'API, rôle `marketplace_app` | oui | URL `postgres://` ou `postgresql://` |
| `DATABASE_URL_MIGRATE` | Base pour la CLI Prisma, rôle propriétaire | non | lue par `prisma.config.ts` seulement |
| `DATABASE_URL_TEST` | Base de test | oui si `NODE_ENV=test` | différente de `DATABASE_URL`; hôte local, nom contenant `test` |
| `JWT_ACCESS_SECRET` | Clé HS256 des jetons d'accès | oui | 32 caractères minimum; les valeurs contenant `change-me` ou `test-only` sont refusées en production |
| `JWT_ISSUER` | Émetteur des jetons | non | `marketplace-api` |
| `JWT_AUDIENCE` | Audience des jetons | non | `marketplace-clients` |
| `ASSISTANT_MODE` | Fournisseur de l'assistant | non | `mock` (défaut) ou `provider` pour l'adaptateur Gemini ; le mode `provider` exige `GEMINI_API_KEY` côté backend |
| `ASSISTANT_TIMEOUT_MS` | Délai d'un tour d'assistant | non | `8000`; entier de 1000 à 15000 |
| `QUOTA_MULTIPLIER` | Multiplicateur des quotas anti-abus (connexion, inscription, recherche, messages, assistant) | non | `1` (limites de production); entier de 1 à 1000. Réservé au staging pour un scan DAST actif (risque accepté) |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_TEST_DB` | Création des conteneurs PostgreSQL | oui pour Docker Compose | utilisées par `docker-compose.yml` |
| `POSTGRES_PORT`, `POSTGRES_TEST_PORT` | Ports hôte des deux bases | oui pour Docker Compose | `5432` et `5433` dans `.env.example` |

Un champ vide est traité comme absent (le défaut s'applique), sauf `CORS_ORIGINS`.

## 3. Erreurs et corrélation

### 3.1 Format

Toute erreur a le même corps :

```json
{ "error": { "code": "NOT_FOUND", "message": "…", "correlationId": "…", "details": [] } }
```

`details` n'apparaît que pour les erreurs de validation. Les messages sont neutres : ils ne contiennent ni identifiant, ni valeur soumise, ni état interne. Les clients se fient à `code`, jamais à `message`. Source : `backend/src/contracts/errors.ts`.

### 3.2 Codes

| Code | HTTP | Signification | Première piste de diagnostic |
|---|---|---|---|
| `BAD_REQUEST` | 400 | Requête refusée par la couche HTTP pour un motif non listé | Vérifier les en-têtes et le corps |
| `VALIDATION_ERROR` | 400 | Paramètres, requête ou corps invalides (curseurs invalides compris) | Lire `details` : `location`, `path`, `code` |
| `MALFORMED_JSON` | 400 | Corps non JSON | Vérifier le JSON envoyé |
| `UNAUTHORIZED` | 401 | Session absente, expirée, altérée ou révoquée | Se reconnecter ou rafraîchir |
| `INVALID_CREDENTIALS` | 401 | Échec de connexion (même message pour compte inconnu, mauvais mot de passe, compte désactivé) | Cherche `auth.login.failed` dans les logs |
| `FORBIDDEN` | 403 | Action interdite (rôle, contrôle CSRF ou Origin) | Cherche `security.access.denied` ou `auth.csrf.rejected` |
| `CORS_FORBIDDEN` | 403 | Origine hors de la liste `CORS_ORIGINS` | Ajouter l'origine exacte à `CORS_ORIGINS` |
| `NOT_FOUND` | 404 | Route inconnue, ressource absente ou privée | Vérifier l'URL et l'identifiant |
| `CONFLICT` | 409 | Conflit d'état (doublon, version périmée, clé d'idempotence réutilisée avec un autre contenu) | Relire la ressource puis réessayer |
| `PAYLOAD_TOO_LARGE` | 413 | Corps plus grand que `BODY_LIMIT` | Réduire le corps |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | Corps non JSON ou encodage non supporté | Envoyer `Content-Type: application/json` |
| `RATE_LIMITED` | 429 | Quota dépassé; en-tête `Retry-After` | Voir section 4 |
| `INTERNAL_ERROR` | 500 | Défaillance inattendue | Retrouver la ligne `unhandled error` avec le `correlationId` |
| `SERVICE_UNAVAILABLE` | 503 | Dépendance (base de données, fournisseur) indisponible ou en dépassement de délai | Vérifier l'état de PostgreSQL |

### 3.3 Suivre une erreur avec le `correlationId`

1. Le client relève `error.correlationId` du corps ou l'en-tête de réponse `X-Request-Id` (les deux ont la même valeur).
2. Un client peut imposer l'identifiant en envoyant `X-Request-Id`, à condition qu'il respecte `[A-Za-z0-9_-]` sur 8 à 64 caractères. Sinon le serveur génère un UUID.
3. Chercher cet identifiant dans les logs JSON : il est dans le champ `req.id` de chaque ligne de requête (`genReqId` de `createApp.ts`), ainsi que dans les lignes émises par `req.log` pendant la même requête.
4. Lire la ligne d'erreur associée :

| Message de log | Niveau | Sens |
|---|---|---|
| `unhandled error` | error | `INTERNAL_ERROR`; l'erreur et sa pile sont dans le champ `err` (côté serveur seulement) |
| `dependency.unavailable` | error | `SERVICE_UNAVAILABLE`; champs `dependency: database` et `code` (code d'erreur du pilote, sans nom d'hôte) |
| `security.access.denied` | warn | `UNAUTHORIZED`, `FORBIDDEN` ou `CORS_FORBIDDEN`; champ `code` |
| `security.quota.exceeded` | warn | `RATE_LIMITED`; champ `code` |

Exemple de recherche (PowerShell, logs redirigés vers un fichier) :

```powershell
Select-String -Path api.log -Pattern '"req":{"id":"<correlationId>"' -SimpleMatch
```

Un `permission denied` (SQLSTATE `42501`) venant du rôle `marketplace_app` signifie qu'un droit manque : relancer `app-role.sql` après la dernière migration (`docs/backend/db-roles.md`).

## 4. Limites et quotas

Les quotas sont des constantes du code, non configurables par variable d'environnement. Ils sont conservés en mémoire du processus : ils sont remis à zéro au redémarrage, et plusieurs instances de l'API demanderaient un magasin partagé (non implémenté). Tout dépassement répond `429 RATE_LIMITED` avec `Retry-After`.

| Quota | Limite | Fenêtre | Clé | Source |
|---|---|---|---|---|
| Échecs de connexion par compte et IP | 5 | 1 min | e-mail normalisé (haché) + IP | `middlewares/rateLimit.ts` |
| Échecs de connexion par IP | 20 | 1 min | IP | `middlewares/rateLimit.ts` |
| Inscriptions | 20 | 1 h | IP | `middlewares/quotas.ts` |
| Création d'annonces | 20 | 1 h | utilisateur | `middlewares/quotas.ts` |
| Modification d'annonces | 60 | 1 h | utilisateur | `middlewares/quotas.ts` |
| Ouverture de conversations | 60 | 1 h | utilisateur | `middlewares/quotas.ts` |
| Recherche publique d'annonces | 120 | 1 min | IP | `middlewares/quotas.ts` |
| Messages envoyés (REST et Socket.IO) | 30 | 1 min | utilisateur | `modules/messages/messages.quota.ts` |
| Messages envoyés dans une conversation | 40 | 1 min | conversation | `modules/messages/messages.quota.ts` |
| Requêtes à l'assistant | 10 | 1 min | utilisateur | `modules/assistant/assistant.quota.ts` |
| Requêtes à l'assistant | 30 | 1 min | IP | `modules/assistant/assistant.quota.ts` |
| Tours d'assistant simultanés | 1 | n/a | utilisateur | `modules/assistant/assistant.quota.ts` |

Les échecs de connexion seuls comptent (une connexion réussie rend son créneau). Les autres quotas comptent chaque requête.

Autres limites de taille :

| Élément | Limite | Source |
|---|---|---|
| Corps JSON | 64 Kio au plus (`BODY_LIMIT`) | `config.ts` |
| Pagination | 20 par défaut, 100 au plus; curseur de 512 caractères au plus | `contracts/pagination.ts` |
| Message de messagerie | 2000 points de code; enveloppe 8192 octets | `messages.schemas.ts` |
| Socket.IO | `maxHttpBufferSize` 8192 octets; 16 envois en file par socket; 32 salles par socket | `modules/realtime/messaging.socket.ts` |
| Titre / description d'annonce | 120 / 5000 points de code | `products.schemas.ts` |
| Texte de recherche | 100 points de code | `products.schemas.ts` |
| E-mail / nom affiché / mot de passe | 254 / 50 / 128 points de code | `auth.schemas.ts` |
| Assistant | message 2000, contexte 8000, réponse 4000 points de code; 10 tours d'historique; 2 appels d'outil par tour | `assistant.schemas.ts` |

## 5. Logs

Les logs sont écrits en JSON sur la sortie standard par pino (`backend/src/infrastructure/logger.ts`). Chaque ligne a `level`, `time` (ISO 8601), `msg`, sans `pid` ni `hostname`.

Champs fréquents :

| Champ | Contenu |
|---|---|
| `req.id` | `correlationId` de la requête |
| `req.method`, `req.url`, `res.statusCode`, `responseTime` | Ligne de requête émise par pino-http (niveau `info`, `warn` pour 4xx, `error` pour 5xx) |
| `userId`, `sessionId`, `familyId`, `transport` | Événements `auth.login.succeeded`, `auth.login.failed`, `auth.csrf.rejected`, `auth.refresh.succeeded`, `auth.logout` (`transport` vaut `web` ou `mobile`) |
| `code` | Code d'erreur des événements `security.*` |
| `assistant` | Statistiques d'un tour d'assistant (`assistant turn`, `assistant turn failed`) |
| `port`, `env`, `signal` | Cycle de vie : `server listening`, `shutting down`, `server closed` |

Masquage (`[REDACTED]`) :

- En-têtes retirés des logs de requêtes : `authorization`, `cookie`, `x-csrf-token` (requête) et `set-cookie` (réponse).
- Tout champ d'un objet de log, à toute profondeur, dont le nom normalisé (minuscules, sans `-` ni `_`) contient `password`, `token`, `secret`, `cookie`, `authorization`, `csrf`, `jwt` ou `apikey`. Cela masque aussi des champs inoffensifs comme `tokenType` : le choix est volontaire.
- Les corps de requête ne sont jamais journalisés.
- Limite connue : les liaisons d'un `logger.child()` ne sont pas filtrées. Ne jamais y mettre de secret.

Le niveau se règle avec `LOG_LEVEL`.

## 6. Arrêt

`Ctrl+C` (SIGINT) ou SIGTERM déclenche l'arrêt propre (`backend/src/app/lifecycle.ts`) :

1. Journalise `shutting down`, ferme Socket.IO (les sockets sont déconnectés) puis le serveur HTTP : plus aucune nouvelle connexion, les requêtes en cours se terminent.
2. Déconnecte Prisma en dernier.
3. Journalise `server closed` et quitte avec le code 0.

Si cela dépasse 10 secondes (`SHUTDOWN_TIMEOUT_MS`), le serveur journalise `graceful shutdown timed out`, coupe les connexions restantes et quitte avec le code 1. Un second signal pendant l'arrêt est ignoré.

Arrêt des bases (depuis la racine) :

```powershell
docker compose --env-file backend/.env stop db-dev db-test
```

`stop` conserve le volume de `db-dev`. `docker compose --env-file backend/.env down -v` supprime ce volume et donc les données de développement : à ne faire qu'en connaissance de cause. La base `db-test` est en `tmpfs` et se vide à chaque arrêt du conteneur.

## 7. Tests

Depuis `backend/`, avec `db-test` démarrée (section 1.2) et `DATABASE_URL_TEST` définie dans `.env` :

| Commande | Effet |
|---|---|
| `npm test` | Suite vitest complète. Le `globalSetup` reconstruit d'abord la base de test depuis les migrations (une fois par exécution) |
| `npm run test:realtime` | Suite vitest avec `vitest.realtime.config.ts` |
| `npm run test:db` | Réinitialise la base de test seule (`scripts/reset-test-db.ts`) |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | Compilation vers `dist/` |

Le garde-fou `tests/helpers/testDbGuard.ts` refuse toute base de test qui n'est pas locale, dont le nom ne contient pas `test` ou qui est identique à `DATABASE_URL`. Les réinitialisations ne peuvent donc pas atteindre la base de développement.

## 8. Données de démonstration

`npm run db:seed` exécute `backend/prisma/seed.ts`. Les données sont fictives et le script peut être relancé sans effet de bord (chaque ligne est un `upsert` sur une clé stable).

| Type | Contenu |
|---|---|
| Catégories | `Électronique`, `Maison`, `Livres` (actives), `Archives` (inactive) |
| Utilisateurs | `alice@example.test`, `bob@example.test`, `carol@example.test` (rôle `USER`), `admin@example.test` (rôle `ADMIN`) |
| Annonces | « Casque audio fictif » (Alice, 450.00 MAD) et « Lot de romans fictifs » (Bob, 120.50 MAD), identifiants fixes `00000000-0000-4000-8000-000000000001` et `…0002` |

Les mots de passe de démonstration sont des valeurs de développement publiques, définies dans `backend/prisma/seed.ts`. Ils ne doivent jamais servir hors d'une machine locale. Le script refuse de s'exécuter si `NODE_ENV` n'est pas `development` ou `test`, ou si `DATABASE_URL` ne vise pas un hôte local (`localhost`, `127.0.0.1`, `[::1]`, `db-dev`, `db-test`) avec un nom de base contenant `dev` ou `test` (`backend/prisma/seed-guard.ts`).
