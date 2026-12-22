# Marketplace DevSecOps

## Présentation de RetroMarket

RetroMarket est une place de marché d'objets rétro (annonces, catalogue, profils, messagerie temps réel, assistant IA) construite avec une chaîne DevSecOps complète. Le dépôt contient une API Node.js/TypeScript (Express, Socket.IO, Prisma, PostgreSQL), un client Web (React, Vite), un client mobile (Expo) et l'infrastructure AWS de recette (Terraform). Table des matières des sections ajoutées : [Architecture](#architecture), [Prérequis](#prérequis), [Démarrage local](#démarrage-local-détaillé), [Variables d'environnement](#variables-denvironnement), [Tests](#tests-par-paquet), [Pipelines](#pipelines-cicd), [AWS](#déploiement-aws-recette), [Sécurité](#documentation-de-sécurité), [Équipe](#équipe-et-responsabilités).

Un backend partagé, deux clients et un module IA côté serveur. Le `package.json` racine orchestre le projet sans dépendance ni workspace : les trois applications gardent leurs dépendances et lockfiles npm séparés.

## Point d'entrée commun

Depuis la racine, avec Node 24 et Docker Desktop prêt :

```powershell
npm run setup
npm run configure:local
npm run dev
```

`setup` installe les trois applications depuis leurs lockfiles. `configure:local` crée uniquement les fichiers locaux absents, avec des secrets aléatoires jamais affichés. Les fichiers existants sont conservés. Les deux clients utilisent l'API réelle `http://localhost:3000/api/v1` ; le fournisseur IA local est explicitement `mock`, indépendamment du mode de l'API.

`dev` construit et démarre le backend et PostgreSQL dans Docker, applique les migrations et prépare les catégories publiques absentes, puis lance le Web sur 5173 et Expo sur 8081 sur l'hôte. Aucun compte ni mot de passe prédéfini n'est créé ; les données et statuts existants sont conservés. Créer les comptes fictifs depuis l'interface. Ctrl+C arrête ces deux clients ; `npm run stack:down` arrête les conteneurs sans supprimer les volumes. `npm run stack:up` propose le lancement des trois applications en conteneurs de développement. Ces commandes ne publient ni image, ni site, ni application.

```powershell
npm test                 # Types, builds et tests des trois applications
npm run test:integration # Backend et services Web/mobile réels, PostgreSQL temporaire
npm run test:browser     # Ajoute l'interface compilée dans un navigateur réel
```

La dernière commande utilise Edge installé sous Windows, Chromium sous Linux, avec sandbox activé. Elle désactive captures, traces et vidéos ; seules des preuves expurgées sont conservées. Elle ne teste pas un appareil mobile natif. Voir [la validation commune](docs/validation-projet-commun.md) pour les résultats et limites.

| Partie | Responsable | Point de liaison |
|---|---|---|
| API, PostgreSQL et autorisations | Mohamed | `backend/src/contracts/openapi.yaml`, services métier partagés REST/Socket.IO |
| Web | Hanane | `web/src/services/api.ts`, `web/src/services/realtime.ts` |
| Mobile et messagerie | Anas | `mobile/src/services/`, contrôleurs de session et conversation |
| Assistant IA et DevSecOps | Abdelilah | `backend/src/modules/assistant/`, `.github/workflows/` |

## Installer sans mélanger les versions React

Node 24 selon les `engines` du dépôt. Depuis la racine :

```powershell
npm --prefix backend ci
npm --prefix web ci --ignore-scripts
npm --prefix mobile ci --ignore-scripts
```

Le `postinstall` backend génère le client Prisma. Aucun workspace npm racine n'est ajouté : Web et mobile utilisent leurs versions React respectives. Les secrets restent dans les fichiers `.env` ignorés. Ne pas copier de clé Gemini, mot de passe ou jeton dans `VITE_*` / `EXPO_PUBLIC_*`.

## Lancer ensemble

Voir [le guide Compose](docs/devsecops/compose-apps.md) pour l'environnement local et l'ordre des migrations. Le backend expose `/api/v1` et Socket.IO sur `/socket.io`, sur le même serveur. Le Web local écoute sur 5173 ; Expo sur 8081. Les ports de ce Compose sont liés au loopback uniquement. Ce fichier sert au développement local, pas au déploiement de livraison.

Pour lancer les clients hors conteneur après préparation de l'API :

```powershell
npm --prefix web run dev
# Dans un autre terminal :
npm --prefix mobile start
```

Web : copier `web/.env.example` en `web/.env.local`, définir `VITE_DEMO_MODE=false` et `VITE_API_BASE_URL` vers l'API réellement démarrée. Mobile : copier `mobile/.env.example` en `mobile/.env.local`, sélectionner `EXPO_PUBLIC_API_MODE=real` et la même API accessible depuis l'appareil. Reprendre les contraintes réseau dans [le guide mobile](mobile/README.md). `localhost` sur téléphone désigne le téléphone ; utiliser le guide ADB pour une redirection USB ou une URL HTTPS de test joignable. Aucun jeton n'est ajouté à l'URL Socket.IO.

Les sessions Web utilisent un cookie de renouvellement HttpOnly/Secure + CSRF et un jeton d'accès en mémoire. Le mobile utilise SecureStore pour le renouvellement et la mémoire pour l'accès. Ne pas transposer le stockage d'un client à l'autre.

Le mode de l'API et celui du fournisseur IA sont indépendants : une API réelle peut répondre `mode: mock` pour l'assistant. Les deux interfaces affichent alors explicitement la simulation. Un fournisseur distant exige une configuration serveur privée et n'est pas appelé par la campagne locale.

## Vérifier les trois parties

```powershell
npm --prefix backend run typecheck
npm --prefix backend run build
# Tests unitaires sans réinitialiser de base existante :
node backend/node_modules/vitest/vitest.mjs run --root backend --config vitest.unit.config.ts
npm --prefix web test
npm --prefix web run build
npm --prefix mobile run typecheck
npm --prefix mobile test -- --watch=false
```

La campagne commune utilise PostgreSQL local 18 sous Windows (`C:/Program Files/PostgreSQL/18/bin`) ou 16 sous Linux (`/usr/lib/postgresql/16/bin`) et crée son propre cluster temporaire. Elle exige les dépendances installées des trois applications :

```powershell
node backend/scripts/validate-mobile-local.mjs --team
```

Elle exerce le vrai backend, les vrais services mobiles et les vrais services Web avec des comptes fictifs et des assertions sur identifiants, séquences et contenus. Le transport de cookies Web est adapté en mémoire sous Node ; ce n'est pas une validation navigateur. SecureStore y est également remplacé par un stockage mémoire : ce n'est pas une validation native. Les rapports expurgés sont dans `docs/anas/preuves/` ; un résultat échoué reste échoué.

Avec `--serve`, le même script garde ensuite l'API temporaire ouverte pour une démonstration locale. Il affiche son URL, jamais les identifiants. Créer de nouveaux comptes fictifs depuis les interfaces. Ctrl+C nettoie le cluster. Ce mode de démonstration doit être validé séparément de la campagne automatique.

Le pipeline existant d'Abdelilah conserve les tests, analyses et images de chaque application. Une compilation Expo Web n'est pas un APK. Les essais sur téléphone, le comportement natif des cookies et SecureStore, le fournisseur IA externe et les déploiements nécessitent leurs preuves propres.

Voir [le bilan de rassemblement](docs/integration-equipe.md) pour la comparaison des branches, les corrections et les résultats réellement obtenus.

## Architecture

Le backend expose l'API REST `/api/v1` et Socket.IO sur le même serveur ; le Web et le mobile consomment le même contrat (`backend/src/contracts/openapi.yaml`). L'assistant IA est appelé côté serveur uniquement. En recette, CloudFront et un WAF servent une instance EC2 qui exécute Caddy, le backend, le Web et PostgreSQL via Docker Compose.

- [Vue d'ensemble](docs/architecture/overview.md)
- [Architecture AWS](docs/aws/architecture.md)
- [Conventions d'API](docs/backend/api-conventions.md), [contrat temps réel](docs/backend/realtime-contract.md), [dictionnaire de données](docs/backend/data-dictionary.md)
- [Intégration de l'assistant](docs/backend/assistant-integration.md) et [contexte IA](docs/ai/retromarket-context.md)
- [Architecture mobile](docs/anas/architecture.md)

## Prérequis

- Node.js 24 (`>=24.3.0 <25`) et npm.
- Docker Desktop (ou Docker Engine avec Compose v2) pour PostgreSQL et la pile locale.
- Git. Pour l'infrastructure : Terraform et AWS CLI v2. Pour le mobile : Expo Go ou un émulateur Android.

## Démarrage local détaillé

Le chemin court `npm run setup`, `npm run configure:local`, `npm run dev` est décrit plus haut. Le pas-à-pas ci-dessous lance chaque partie séparément.

```powershell
# 1. Dépendances et fichiers d'environnement
npm run setup
Copy-Item .env.example .env                       # interpolation Docker Compose
Copy-Item backend/.env.example backend/.env       # puis remplacer les secrets locaux

# 2. Bases PostgreSQL de développement et de test (depuis la racine)
docker compose --env-file backend/.env up -d --wait db-dev db-test

# 3. Backend : client Prisma, migrations, données, serveur
npm --prefix backend run prisma:generate
npm --prefix backend run db:migrate:deploy        # ou db:migrate en développement
npm --prefix backend run db:init:categories       # catégories publiques
npm --prefix backend run db:seed                  # protégé par seed-guard.ts
npm --prefix backend run dev                      # API sur http://localhost:3000/api/v1

# 4. Web (autre terminal)
npm --prefix web run dev                          # http://localhost:5173

# 5. Mobile Expo (autre terminal)
npm --prefix mobile start                         # Expo sur le port 8081
```

Les ports des bases suivent `POSTGRES_PORT` et `POSTGRES_TEST_PORT`. Le service Compose `backend` n'est pas nécessaire pour ce parcours. `npm run stack:down` arrête les conteneurs.

## Variables d'environnement

Aucune valeur n'est versionnée ; les fichiers `.example` listent les noms. Ne jamais placer de secret dans `VITE_*` ni `EXPO_PUBLIC_*`.

| Fichier | Variables |
|---|---|
| `.env.example` (Compose) | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_TEST_DB`, `POSTGRES_PORT`, `POSTGRES_TEST_PORT`, `JWT_ACCESS_SECRET`, `WEB_API_BASE_URL`, `MOBILE_API_URL` (optionnelles) |
| `backend/.env.example` | `NODE_ENV`, `PORT`, `LOG_LEVEL`, `CORS_ORIGINS`, `TRUST_PROXY`, `BODY_LIMIT`, `DATABASE_URL`, `DATABASE_URL_MIGRATE`, `DATABASE_URL_TEST`, `JWT_ACCESS_SECRET`, `JWT_ISSUER`, `JWT_AUDIENCE`, `ASSISTANT_MODE`, `ASSISTANT_TIMEOUT_MS`, `QUOTA_MULTIPLIER`, `GEMINI_MODEL`, `GEMINI_API_KEY` (optionnelle), `MEDIA_BUCKET`, `MEDIA_PUBLIC_BASE_URL`, `MEDIA_MAX_BYTES`, `AWS_REGION` (médias, optionnelles) |
| `web/.env.example` | `VITE_API_BASE_URL`, `VITE_DEMO_MODE`, `VITE_ALLOW_LOCAL_HTTP` |
| `mobile/.env.example` | `EXPO_PUBLIC_API_MODE`, `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_API_TIMEOUT_MS`, `EXPO_PUBLIC_ALLOW_LOCAL_HTTP` |

## Tests par paquet

| Paquet | Commandes (depuis la racine) |
|---|---|
| Racine | `npm test` (types, builds et tests des trois applications), `npm run test:integration`, `npm run test:browser` |
| Backend | `npm --prefix backend run lint`, `typecheck`, `test`, `test:realtime`, `test:db` (réinitialise la base de test) |
| Web | `npm --prefix web run lint`, `npm --prefix web test`, `npm --prefix web run build`, `npm --prefix web run security:audit` |
| Mobile | `npm --prefix mobile run typecheck`, `npm --prefix mobile test`, `security:source`, `security:audit`, `test:release` |
| Scripts CI | `node --test .github/scripts/*.test.mjs .github/ai/*.test.mjs` |

Le détail des limites de chaque campagne est dans [la validation commune](docs/validation-projet-commun.md).

## Pipelines CI/CD

| Workflow | Déclencheur | Rôle |
|---|---|---|
| `ci.yml` (Continuous Integration) | push `main`, `staging`, `production`, `develop` ; PR ; manuel | Tests, analyses et images de chaque application |
| `cd.yaml` (Continuous Delivery) | fin de la CI | Livraison des images |
| `sast.yml` (SAST) | PR et push | Analyse statique (Semgrep) |
| `iac-security.yml` (IaC Security) | PR et push | Analyse de l'infrastructure Terraform |
| `ai-security-review.yml` (AI Security Review) | PR vers `develop` et `staging` | Revue de sécurité assistée par IA |
| `deploy-aws.yml` (Deploy AWS) | push `staging` ; manuel | Déploiement de la recette sur AWS |
| `scheduled-security.yml` | quotidien (04:17 UTC) ; manuel | Surveillance de sécurité planifiée |

Documentation : [CI](docs/devsecops/ci.md), [pipeline augmenté par l'IA](docs/devsecops/ai-augmented-pipeline.md), [code généré par IA](docs/devsecops/ai-generated-code.md), [SonarCloud](docs/sonar-integration-2026-12-20.md).

## Déploiement AWS (recette)

La recette tourne sur AWS (région `eu-north-1`) via Terraform dans `infra/`. Procédures d'exploitation : [RUNBOOK](docs/aws/RUNBOOK.md). Voir aussi [le plan](docs/aws/PLAN.md), [le script de démonstration](docs/aws/DEMO-SCRIPT.md), [les coûts et le démontage](docs/aws/cost-and-teardown.md) et [le README infra](infra/README.md).

## Documentation de sécurité

- DevSecOps : [matrice palier 1](docs/devsecops/tier1-matrix.md), [matrice palier 2](docs/devsecops/tier2-matrix.md), [modèles de menaces](docs/devsecops/threat-models.md), [avancement](docs/devsecops/progress.md), [actions humaines](docs/devsecops/human-actions.md), [Compose](docs/devsecops/compose-apps.md).
- Modèles de menaces STRIDE : [backend](docs/backend/stride.md), [Web](docs/web/stride.md), [mobile](docs/anas/stride.md), [cloud](docs/aws/threat-model-cloud.md).
- Correspondances OWASP : [backend](docs/backend/owasp-mapping.md), [API Top 10 2023](docs/backend/owasp-api-top10-2023.md), [Mobile Top 10 2024](docs/mobile/owasp-mobile-top10-2024.md), [Web (Top 10 2025)](docs/web/owasp-top10-2025.md).
- Contrôles : [matrice de sécurité backend](docs/backend/security-matrix.md), [registre](docs/backend/security-register.md), [politique de session](docs/backend/session-policy.md), [rôles de base de données](docs/backend/db-roles.md), [contrôles AWS](docs/aws/security-controls-matrix.md), [politiques AWS](docs/aws/security-policies.md), [réponse aux incidents](docs/aws/incident-response-runbook.md), [sécurité de l'assistant](docs/ai/security.md).
- Politique de divulgation : [SECURITY.md](SECURITY.md).

## Équipe et responsabilités

La propriété du code suit [`.github/CODEOWNERS`](.github/CODEOWNERS).

| Membre | Périmètre | Fiche |
|---|---|---|
| Mohamed ELKHANFAF | Backend, PostgreSQL, infrastructure AWS, documents DevSecOps | [fiche](docs/responsibilities/Khanfaf_ELKHANFAF.md) |
| Hanane ELFADIL | Application Web | [fiche](docs/responsibilities/Hannane_ELFADIL.md) |
| Anas HALLOUMI | Application mobile et messagerie | [fiche](docs/responsibilities/Anas_HALLOUMI.md) |
| Abdelilah ERRAGUIBI | Assistant IA, pipelines CI/CD, Docker, SonarCloud | [fiche](docs/responsibilities/Abdelillah_ERRAGUIBI.md) |
