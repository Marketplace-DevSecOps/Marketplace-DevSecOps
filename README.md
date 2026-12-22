# RetroMarket : marketplace sécurisée de seconde main (DevSecOps)

[![CI](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/workflows/ci.yml)
[![SAST](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/workflows/sast.yml/badge.svg?branch=develop)](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/workflows/sast.yml)
[![IaC Security](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/workflows/iac-security.yml/badge.svg?branch=develop)](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/workflows/iac-security.yml)
[![Deploy AWS](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/workflows/deploy-aws.yml/badge.svg?branch=staging)](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/workflows/deploy-aws.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=Marketplace-DevSecOps_Marketplace-DevSecOps&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=Marketplace-DevSecOps_Marketplace-DevSecOps)

Place de marché d'objets de seconde main (Web, mobile, API, assistant IA), construite et livrée sur AWS par une chaîne DevSecOps complète.

| Accès rapide | Lien |
|---|---|
| Application en ligne (recette AWS) | <https://dgycldtteiz6x.cloudfront.net> |
| Code source | <https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps> |
| Architecture | [docs/architecture/overview.md](docs/architecture/overview.md) |
| Matrice DevSecOps (11/11) | [docs/devsecops/tier1-matrix.md](docs/devsecops/tier1-matrix.md) |
| Rapport et présentation | Livrables déposés sur ecampus-fst |

## Sommaire

1. [Contexte et équipe](#1-contexte-et-équipe)
2. [Aperçu fonctionnel](#2-aperçu-fonctionnel)
3. [Architecture](#3-architecture)
4. [Pipeline DevSecOps](#4-pipeline-devsecops)
5. [Structure du dépôt](#5-structure-du-dépôt)
6. [Prérequis](#6-prérequis)
7. [Installation et configuration](#7-installation-et-configuration)
8. [Exécution](#8-exécution)
9. [Tests et contrôles de sécurité locaux](#9-tests-et-contrôles-de-sécurité-locaux)
10. [Déploiement AWS (recette)](#10-déploiement-aws-recette)
11. [Sécurité](#11-sécurité)
12. [Index de la documentation](#12-index-de-la-documentation)
13. [Limites connues et licence](#13-limites-connues-et-licence)

## 1. Contexte et équipe

Projet 3 du module **Sécurité des applications et des services**, filière IRISI 3, FST Marrakech (Université Cadi Ayyad). Encadrant : **Pr. SADQI Yassine**.

| Membre | Rôle | Fiche |
|---|---|---|
| ELKHANFAF Mohamed | Backend, PostgreSQL, infrastructure AWS et Terraform | [fiche](docs/responsibilities/Khanfaf_ELKHANFAF.md) |
| HALLOUMI Anas | Application mobile et messagerie temps réel | [fiche](docs/responsibilities/Anas_HALLOUMI.md) |
| ELFADIL Hanane | Application Web | [fiche](docs/responsibilities/Hannane_ELFADIL.md) |
| ERRAGUIBI Abdelilah | Assistant IA, pipelines CI/CD, Docker, SonarCloud | [fiche](docs/responsibilities/Abdelillah_ERRAGUIBI.md) |

La propriété du code et les relecteurs obligatoires sont définis dans [`.github/CODEOWNERS`](.github/CODEOWNERS).

## 2. Aperçu fonctionnel

- **Comptes** : inscription, connexion, sessions renouvelables (cookie HttpOnly et CSRF sur le Web, SecureStore sur le mobile), profil public.
- **Annonces** : catalogue avec recherche, filtres, tri et pagination ; création et modification par le propriétaire seul ; photos envoyées directement vers un seau S3 privé par formulaire présigné, puis réencodées côté serveur.
- **Messagerie temps réel** : conversations acheteur-vendeur par REST et Socket.IO, envois idempotents et reprise de l'historique après coupure.
- **Assistant IA** : chat borné sur le catalogue (Gemini en recette, fournisseur `mock` en local), appelé uniquement côté serveur, avec quotas et validation des sorties.

Un seul backend sert les deux clients avec le même contrat (`backend/src/contracts/openapi.yaml`).

![Page d'accueil du client Web](web/captures/group-2/home-1280x800.png)

## 3. Architecture

```mermaid
flowchart LR
    subgraph Clients
        WEB["Client Web<br/>React 19 + Vite"]
        MOB["Client mobile<br/>Expo SDK 58"]
    end
    subgraph Bord["Bord AWS"]
        CF["CloudFront + WAFv2"]
    end
    subgraph EC2["Instance EC2 (Docker Compose, accès SSM)"]
        CADDY["Caddy"]
        STATIC["web : fichiers statiques + CSP"]
        API["backend : API REST /api/v1<br/>+ Socket.IO"]
        DB[("PostgreSQL 16")]
    end
    S3["S3 médias (privé, OAC)"]
    GEM["Google Gemini"]
    SSM["SSM Parameter Store<br/>secrets chiffrés KMS"]
    WEB -->|HTTPS / WSS| CF
    MOB -->|HTTPS / WSS| CF
    CF -->|"/media/*"| S3
    CF -->|"défaut, /api/*, /socket.io/*"| CADDY
    CADDY --> STATIC
    CADDY --> API
    API --> DB
    API -->|URL présignées| S3
    API -->|requête bornée| GEM
    EC2 -->|lecture des secrets| SSM
```

Le groupe de sécurité de l'instance n'accepte que CloudFront ; aucun port SSH n'est ouvert. Composants, flux (connexion, images, messagerie, assistant), interfaces et frontières de confiance : [vue d'ensemble](docs/architecture/overview.md) et [architecture AWS](docs/aws/architecture.md).

## 4. Pipeline DevSecOps

```mermaid
flowchart TB
    DEV["Poste développeur<br/>hook pre-commit : Gitleaks + ESLint"] --> PR["Pull request vers develop ou staging"]
    subgraph CHK["Contrôles sur PR et push"]
        CI["ci.yml : tests backend, Web, mobile,<br/>intégration, SonarCloud, SCA, Gitleaks,<br/>build, Trivy image"]
        SAST["sast.yml : Semgrep + ESLint"]
        IAC["iac-security.yml : Terraform,<br/>Trivy config, Checkov"]
        AIR["ai-security-review.yml :<br/>revue IA Bedrock (consultative)"]
    end
    PR --> CHK
    CHK --> REV["Revue humaine obligatoire<br/>branche protégée, 1 approbation"]
    REV --> STG["Fusion sur staging"]
    subgraph DEP["deploy-aws.yml"]
        GATE["Barrière : CI verte sur le commit exact"]
        BUILD["Build, Trivy HIGH/CRITICAL bloquant,<br/>SBOM CycloneDX"]
        ECR["Push ECR immuable + signature cosign"]
        SSMD["Déploiement SSM + migrations"]
        SMOKE["Test de fumée via CloudFront"]
        RB["Retour arrière automatique"]
        ZAP["DAST : ZAP authentifié"]
        GATE --> BUILD --> ECR --> SSMD --> SMOKE
        SMOKE -->|échec| RB
        SMOKE -->|succès| ZAP
    end
    STG --> DEP
    SCHED["scheduled-security.yml<br/>chaque jour 04:17 UTC : npm audit, Trivy, ZAP"]
    DEP -.-> SCHED
```

L'accès à AWS se fait sans clé stockée : GitHub OIDC vers le rôle `marketplace-deploy`, accepté uniquement pour la branche `staging`. Détails : [CI](docs/devsecops/ci.md).

**Pratiques Tier 1 (Prates et Pereira, Tableau 7) : 11/11 validées**, chacune avec une exécution observée.

| Pratique | Outil | Où | Preuve |
|---|---|---|---|
| SAST | Semgrep, ESLint, SonarCloud | `sast.yml` (Semgrep ERROR, ESLint), `ci.yml` (SAST and SonarQube analysis) | [sast](docs/devsecops/evidence/sast/README.md) |
| DAST | OWASP ZAP authentifié et passif | `deploy-aws.yml` (DAST), `scheduled-security.yml` | [triage DAST](docs/devsecops/evidence/dast/triage.md) |
| Tests de sécurité automatisés | Vitest, Jest | `ci.yml` (test-backend, test-web, test-mobile, integration) | [tests](docs/devsecops/evidence/tests/README.md) |
| Analyse de vulnérabilités | npm audit, Trivy, scan ECR | `ci.yml` (sca, container-security), `deploy-aws.yml` (Build, scan, SBOM) | [scanning](docs/devsecops/evidence/scanning/README.md) |
| Surveillance continue | CloudTrail, CloudWatch, SNS, AWS Config | `infra/main/audit.tf`, `infra/main/monitoring.tf`, `scheduled-security.yml` | [monitoring](docs/devsecops/evidence/monitoring/README.md) |
| Intégration continue | GitHub Actions | `ci.yml`, job « Require shared CI » de `deploy-aws.yml` | [ci](docs/devsecops/evidence/ci/README.md) |
| Modélisation des menaces | STRIDE | Web, backend, mobile, cloud | [threat-models](docs/devsecops/threat-models.md) |
| Shift left | Gitleaks, ESLint avant commit | `.githooks/pre-commit`, `ci.yml` (secret-scanning) | [shift-left](docs/devsecops/evidence/shift-left/README.md) |
| Collaboration | Tickets, modèle de PR, CODEOWNERS | `.github/pull_request_template.md`, `.github/CODEOWNERS` | [collaboration](docs/devsecops/evidence/collaboration/README.md) |
| Déploiement continu | ECR, SSM, test de fumée, retour arrière | `deploy-aws.yml` (Push to ECR and deploy) | [cd](docs/devsecops/evidence/cd/README.md) |
| Revue de code | Protection de branche, CODEOWNERS, revue IA | `develop` et `staging` protégées, `ai-security-review.yml` | [review](docs/devsecops/evidence/review/README.md) |

Les pratiques Tier 2 sont suivies dans la [matrice Tier 2](docs/devsecops/tier2-matrix.md).

## 5. Structure du dépôt

```text
Marketplace-DevSecOps/
├── backend/              API Node.js/TypeScript : Express, Socket.IO, Prisma, assistant IA
├── web/                  Client Web React + Vite et son serveur statique (CSP)
├── mobile/               Client mobile Expo / React Native
├── infra/
│   ├── bootstrap/        Terraform : seau S3 de l'état distant (exécuté une fois)
│   ├── main/             Terraform : VPC, EC2, CloudFront, WAF, S3, ECR, OIDC, audit
│   ├── deploy/           Compose AWS, Caddy, script de déploiement et test de fumée
│   └── scripts/          preflight.ps1 (lecture seule), teardown.ps1 (démantèlement)
├── .github/
│   ├── workflows/        CI, SAST, IaC, revue IA, déploiement AWS, surveillance quotidienne
│   ├── scripts/          Scripts appelés par les workflows (attente CI, déploiement SSM)
│   ├── ai/               Revue de sécurité des PR par Amazon Bedrock
│   └── zap/              Configuration et contrôles OWASP ZAP
├── .githooks/            Hook pre-commit facultatif (Gitleaks + ESLint)
├── docs/                 Architecture, sécurité, preuves DevSecOps, guides par membre
├── docker-compose.yml    Pile de développement local (PostgreSQL, backend, web, mobile)
├── package.json          Scripts d'orchestration (aucune dépendance, aucun workspace)
├── .env.example          Variables d'interpolation de Docker Compose
├── .gitleaks.toml        Règles de détection de secrets
├── sonar-project.properties  Configuration SonarCloud
└── SECURITY.md           Politique de signalement des vulnérabilités
```

Les trois applications gardent leurs dépendances et lockfiles npm séparés ; le `package.json` racine ne fait qu'orchestrer.

## 6. Prérequis

| Outil | Version | Usage |
|---|---|---|
| Node.js | 24 (`>=24.3.0 <25`, champ `engines`) | Les trois applications |
| npm | Fourni avec Node 24 | Installation depuis les lockfiles |
| Docker Desktop | Docker Engine avec Compose v2 | PostgreSQL 16 et pile locale |
| Git | Récent | Clonage, hook facultatif |
| Expo Go | Compatible SDK 58, ou émulateur Android | Essai du mobile sur appareil |
| Gitleaks | 8 (facultatif) | Hook pre-commit |
| Terraform | `>= 1.10.0` (facultatif) | Infrastructure AWS uniquement |
| AWS CLI | v2 (facultatif) | Infrastructure AWS uniquement |

## 7. Installation et configuration

Toutes les commandes se lancent depuis la racine du dépôt, sous PowerShell.

```powershell
git clone https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps.git
cd Marketplace-DevSecOps
npm run setup             # installe backend, web et mobile depuis leurs lockfiles
npm run configure:local   # crée les fichiers .env locaux absents
```

`configure:local` génère des secrets aléatoires sans les afficher et ne remplace aucun fichier existant. Les deux clients pointent vers l'API réelle `http://localhost:3000/api/v1` ; l'assistant local utilise le fournisseur `mock`.

Pour une installation manuelle équivalente :

```powershell
npm --prefix backend ci                      # le postinstall génère le client Prisma
npm --prefix web ci --ignore-scripts
npm --prefix mobile ci --ignore-scripts
Copy-Item .env.example .env                  # interpolation Docker Compose
Copy-Item backend/.env.example backend/.env  # puis remplacer les secrets locaux
Copy-Item web/.env.example web/.env.local    # VITE_DEMO_MODE=false pour l'API réelle
Copy-Item mobile/.env.example mobile/.env.local  # EXPO_PUBLIC_API_MODE=real
```

| Fichier | Variables principales |
|---|---|
| `.env.example` (Compose) | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_TEST_DB`, `POSTGRES_PORT`, `POSTGRES_TEST_PORT`, `JWT_ACCESS_SECRET`, `WEB_API_BASE_URL`, `MOBILE_API_URL` |
| `backend/.env.example` | `PORT`, `CORS_ORIGINS`, `TRUST_PROXY`, `DATABASE_URL`, `DATABASE_URL_MIGRATE`, `DATABASE_URL_TEST`, `JWT_ACCESS_SECRET`, `JWT_ISSUER`, `JWT_AUDIENCE`, `ASSISTANT_MODE`, `GEMINI_MODEL`, `GEMINI_API_KEY` (facultative), `MEDIA_BUCKET`, `AWS_REGION` (médias, facultatives) |
| `web/.env.example` | `VITE_API_BASE_URL`, `VITE_DEMO_MODE`, `VITE_ALLOW_LOCAL_HTTP` |
| `mobile/.env.example` | `EXPO_PUBLIC_API_MODE`, `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_API_TIMEOUT_MS`, `EXPO_PUBLIC_ALLOW_LOCAL_HTTP` |

> **Règle de sécurité.** Aucune valeur n'est versionnée et les fichiers `.env` sont ignorés par Git. Ne jamais placer de mot de passe, jeton ou clé (Gemini comprise) dans `VITE_*` ni `EXPO_PUBLIC_*` : ces variables sont publiques dans les bundles.

Pour le Web, utiliser `localhost` partout (pas `127.0.0.1`) : les cookies de session sont liés au nom d'hôte. Sur un téléphone, `localhost` désigne le téléphone : suivre le [guide mobile](mobile/README.md) (redirection USB ADB ou URL HTTPS joignable).

## 8. Exécution

### Pile complète

```powershell
npm run dev
```

Cette commande démarre PostgreSQL et le backend dans Docker, applique les migrations et ajoute les catégories publiques absentes, puis lance le Web et Expo sur l'hôte. Aucun compte prédéfini n'est créé : créer des comptes fictifs depuis l'interface.

| Service | Adresse |
|---|---|
| API REST et Socket.IO | <http://localhost:3000/api/v1> (santé : `/api/v1/health`) |
| Client Web | <http://localhost:5173> |
| Expo (mobile) | port 8081, QR code pour Expo Go |

Arrêt : `Ctrl+C` arrête le Web et Expo ; `npm run stack:down` arrête les conteneurs sans supprimer les volumes.

### Chaque application séparément

```powershell
docker compose --env-file backend/.env up -d --wait db-dev db-test   # bases PostgreSQL
npm --prefix backend run db:migrate:deploy
npm --prefix backend run db:init:categories
npm --prefix backend run dev        # API sur le port 3000
npm run dev:web                     # autre terminal, Web sur le port 5173
npm run dev:mobile                  # autre terminal, Expo sur le port 8081
```

`npm run stack:up` lance aussi les trois applications en conteneurs de développement ; l'ordre des migrations est décrit dans le [guide Compose](docs/devsecops/compose-apps.md). Ces commandes ne publient ni image ni application.

### Modes de démonstration

| Mode | Réglage | Effet |
|---|---|---|
| Web fictif | `VITE_DEMO_MODE=true` dans `web/.env.local` | Écrans et données fictives, sans API |
| Mobile fictif | `npm --prefix mobile run demo:go:mock` | Données fictives, bandeau « MODE MOCK » visible |
| Mobile réel | `npm --prefix mobile run demo:go` | Exige une API réelle configurée |
| Assistant simulé | `ASSISTANT_MODE=mock` (défaut local) | Réponses `mode: mock` affichées comme telles |

Le mode de l'API et celui de l'assistant sont indépendants. Le plus simple pour évaluer le projet reste [l'application en ligne](https://dgycldtteiz6x.cloudfront.net), où l'assistant utilise Gemini.

## 9. Tests et contrôles de sécurité locaux

```powershell
npm test                    # types, builds et tests des trois applications
npm run test:integration    # vrai backend + services Web et mobile, PostgreSQL temporaire
npm run test:browser        # ajoute l'interface compilée dans un navigateur réel (Edge sous Windows)
```

| Partie | Commandes |
|---|---|
| Backend | `npm --prefix backend run lint`, `typecheck`, `test`, `test:realtime`, `test:db` (réinitialise la base de test) |
| Web | `npm --prefix web run lint`, `npm --prefix web test`, `npm --prefix web run build`, `npm --prefix web run security:audit` |
| Mobile | `npm --prefix mobile run typecheck`, `npm --prefix mobile test`, `security:source`, `security:audit`, `test:release` |
| Scripts CI | `node --test .github/scripts/*.test.mjs .github/ai/*.test.mjs` |
| Terraform | `terraform -chdir=infra/main fmt -recursive -check`, puis `init -backend=false` et `validate` |

Hook pre-commit facultatif (Gitleaks 8 requis), qui bloque un secret ou une erreur ESLint avant le commit :

```powershell
git config --local core.hooksPath .githooks
git config --local --unset core.hooksPath   # pour le désactiver
```

Les résultats et limites de chaque campagne sont dans [la validation commune](docs/validation-projet-commun.md) et les [audits locaux](docs/devsecops/evidence/tests/local.md).

## 10. Déploiement AWS (recette)

La recette tourne en région `eu-north-1` (`us-east-1` sert uniquement au WAF de CloudFront). Terraform est exécuté depuis un poste autorisé ; la CI n'applique jamais l'infrastructure.

1. **Bootstrap** (`infra/bootstrap/`, une seule fois) : seau S3 chiffré et versionné pour l'état distant.
2. **Pile principale** (`infra/main/`) : VPC, EC2, CloudFront, WAF, S3 médias, ECR, rôle OIDC, CloudTrail, AWS Config, alarmes.

```powershell
pwsh ./infra/scripts/preflight.ps1      # vérifications en lecture seule
cd infra/main
$bucket = terraform -chdir=../bootstrap output -raw state_bucket_name
terraform init -backend-config="bucket=$bucket"
terraform plan -out main.tfplan          # à relire avant d'appliquer
terraform apply main.tfplan
```

3. **Livraison** : une fusion sur `staging` déclenche `deploy-aws.yml`. Le workflow attend la CI du commit exact, construit et scanne les images, les publie sur ECR, déploie par SSM, exécute le test de fumée, revient automatiquement à la version précédente en cas d'échec, puis lance ZAP authentifié.
4. **Démantèlement** : `pwsh -File infra/scripts/teardown.ps1` (export des preuves, destruction, vérifications ; confirmation `DESTROY` demandée). Options `-ExportOnly` et `-VerifyOnly`.

Documentation : [README infra](infra/README.md), [déploiement](infra/deploy/README.md), [RUNBOOK](docs/aws/RUNBOOK.md), [plan](docs/aws/PLAN.md), [coûts et démantèlement](docs/aws/cost-and-teardown.md), [réponse aux incidents](docs/aws/incident-response-runbook.md).

## 11. Sécurité

| Référentiel | Document |
|---|---|
| OWASP Top 10:2025 (Web) | [docs/web/owasp-top10-2025.md](docs/web/owasp-top10-2025.md) |
| OWASP API Security Top 10:2023 | [docs/backend/owasp-api-top10-2023.md](docs/backend/owasp-api-top10-2023.md) |
| OWASP Mobile Top 10:2024 | [docs/mobile/owasp-mobile-top10-2024.md](docs/mobile/owasp-mobile-top10-2024.md) |
| OWASP LLM Top 10:2025 (assistant) | [docs/ai/security.md](docs/ai/security.md), [tests adverses](docs/devsecops/evidence/llm/README.md) |
| Modèles de menaces STRIDE | [index](docs/devsecops/threat-models.md) : [backend](docs/backend/stride.md), [Web](docs/web/stride.md), [mobile](docs/anas/stride.md), [cloud](docs/aws/threat-model-cloud.md) |
| Contrôles AWS | [matrice](docs/aws/security-controls-matrix.md), [politiques](docs/aws/security-policies.md) |
| Signalement de vulnérabilités | [SECURITY.md](SECURITY.md) |
| Code généré par IA | [politique](docs/devsecops/ai-generated-code.md) |
| Pipeline augmenté par l'IA | [revue Bedrock des PR](docs/devsecops/ai-augmented-pipeline.md) |

Principes appliqués : autorisation décidée côté serveur (propriétaire ou participant), validation Zod des entrées, quotas, CSP stricte, jeton d'accès en mémoire, rôle PostgreSQL applicatif sans DDL, secrets dans SSM Parameter Store, aucun secret dans le dépôt (Gitleaks en local et en CI).

## 12. Index de la documentation

| Sujet | Documents |
|---|---|
| Architecture | [vue d'ensemble](docs/architecture/overview.md), [AWS](docs/aws/architecture.md), [mobile](docs/anas/architecture.md) |
| API | [conventions](docs/backend/api-conventions.md), [contrat temps réel](docs/backend/realtime-contract.md), [dictionnaire de données](docs/backend/data-dictionary.md), [rôles de base](docs/backend/db-roles.md) |
| Sessions et droits | [politique de session](docs/backend/session-policy.md), [matrice des droits](docs/backend/security-matrix.md), [registre de sécurité](docs/backend/security-register.md) |
| Assistant IA | [intégration](docs/backend/assistant-integration.md), [contexte](docs/ai/retromarket-context.md), [sécurité](docs/ai/security.md) |
| DevSecOps | [Tier 1](docs/devsecops/tier1-matrix.md), [Tier 2](docs/devsecops/tier2-matrix.md), [CI](docs/devsecops/ci.md), [Compose](docs/devsecops/compose-apps.md), [journal](docs/devsecops/progress.md) |
| Qualité | [intégration SonarCloud](docs/sonar-integration-2026-12-20.md), [validation commune](docs/validation-projet-commun.md), [bilan d'intégration](docs/integration-equipe.md) |
| Exploitation AWS | [RUNBOOK](docs/aws/RUNBOOK.md), [script de démonstration](docs/aws/DEMO-SCRIPT.md), [coûts et démantèlement](docs/aws/cost-and-teardown.md) |
| Applications | [backend](backend/README.md), [Web](web/README.md), [mobile](mobile/README.md) |

## 13. Limites connues et licence

- **Disponibilité** : une seule instance EC2 dans une seule zone, base PostgreSQL en conteneur sur le même hôte. Ce choix de coût est assumé pour le contexte pédagogique ([architecture, §5](docs/architecture/overview.md#5-déploiement-aws)).
- **Segment interne** : CloudFront joint l'instance en HTTP, protégé par un groupe de sécurité limité aux adresses CloudFront.
- **Mobile** : aucun APK ou IPA publié ; le comportement natif (SecureStore, appareil réel) n'est validé que partiellement ([validation commune](docs/validation-projet-commun.md)).
- **Actions encore ouvertes** : suivies dans [les interventions humaines](docs/devsecops/human-actions.md).

**Licence.** Projet académique réalisé à la FST Marrakech. Aucune licence open source n'est accordée : tous droits réservés aux auteurs. Le code est publié pour évaluation.
