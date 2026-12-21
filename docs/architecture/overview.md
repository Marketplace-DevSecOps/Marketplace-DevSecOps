# Architecture globale de Secure Marketplace

Ce document donne la vue d'ensemble du système : composants, flux de données, interfaces, frontières de confiance, déploiement AWS et pipeline. Il décrit ce que le code du dépôt déclare. Chaque chemin cité existe dans le dépôt. Les détails de l'infrastructure AWS sont dans [docs/aws/architecture.md](../aws/architecture.md), ceux de la sécurité du Web dans [docs/web/owasp-top10-2025.md](../web/owasp-top10-2025.md) et ceux du backend dans [docs/backend/owasp-mapping.md](../backend/owasp-mapping.md).

Règle de lecture : un schéma montre l'intention du code et de la configuration. Une affirmation d'exécution (« déployé », « mesuré ») renvoie à une preuve dans `docs/devsecops/evidence/`. Ce qui n'a pas d'exécution prouvée est signalé.

## 1. Composants

| Composant | Rôle | Technologie | Emplacement |
|---|---|---|---|
| Client Web | Application monopage (annonces, messagerie, assistant, profil) | React 19, Vite 7, TypeScript | `web/src/` |
| Serveur statique Web | Sert le bundle et applique la CSP et les en-têtes de sécurité | Node 24, module `node:http` | `web/server.mjs`, `web/Dockerfile` |
| Client mobile | Application Expo, mêmes contrats que le Web (routes `/auth/mobile/*`) | Expo, React Native, Socket.IO client | `mobile/` |
| API backend | REST `/api/v1`, Socket.IO pour la messagerie, assistant, images | Node 24, Express, Prisma, Zod, Socket.IO | `backend/src/` |
| Base de données | Données métier et sessions | PostgreSQL 16 | `backend/prisma/schema.prisma`, `backend/prisma/migrations/` |
| Assistant | Chat borné, un outil de lecture sur le catalogue | Fournisseur `mock` ou Gemini (configurable) | `backend/src/modules/assistant/` |
| Stockage d'images | Seau S3 privé, publié via CloudFront `/media/*` | S3, Origin Access Control | `infra/main/media.tf`, `backend/src/modules/media/` |
| Proxy d'origine | Route `/api/*` et `/socket.io/*` vers l'API, le reste vers le Web | Caddy 2.10 | `infra/deploy/Caddyfile.web`, `infra/deploy/Caddyfile.api` |
| Bord | TLS, en-têtes de sécurité, WAF, cache des médias | CloudFront, WAFv2 | `infra/main/cloudfront.tf`, `infra/main/waf.tf` |
| Hôte d'exécution | Une instance EC2, Compose durci, accès par SSM uniquement | Amazon Linux 2023, Docker Compose | `infra/main/ec2.tf`, `infra/deploy/docker-compose.aws.yml` |
| Pipeline | Tests, analyses, build, déploiement, DAST, revue IA | GitHub Actions | `.github/workflows/` |

Le backend est organisé en modules (`auth`, `users`, `products`, `categories`, `conversations`, `messages`, `media`, `assistant`, `realtime`, `health`). Les routes sont montées dans `backend/src/app/routes.ts` et le serveur temps réel est rattaché dans `backend/src/modules/realtime/realtime.ts`.

```mermaid
flowchart TB
    subgraph CLIENTS["Clients"]
        WEB["Client Web (SPA React)<br/>web/src"]
        MOB["Client mobile (Expo)<br/>mobile/"]
    end
    subgraph EDGE["Bord AWS"]
        CF["CloudFront + WAFv2<br/>infra/main/cloudfront.tf, waf.tf"]
        S3["S3 media (privé, OAC)<br/>infra/main/media.tf"]
    end
    subgraph HOST["Instance EC2 (Docker Compose)<br/>infra/deploy/docker-compose.aws.yml"]
        CADDY["Caddy (reverse proxy)"]
        STATIC["web : serveur statique + CSP<br/>web/server.mjs"]
        API["backend : API REST + Socket.IO<br/>backend/src"]
        DB[("PostgreSQL 16<br/>réseau interne")]
    end
    LLM["Fournisseur d'assistant (Gemini)<br/>backend/src/modules/assistant/providers"]
    WEB --> CF
    MOB --> CF
    CF -->|"/media/*"| S3
    CF -->|"défaut, /api/*, /socket.io/*"| CADDY
    CADDY -->|"défaut"| STATIC
    CADDY -->|"/api/*, /socket.io/*"| API
    API --> DB
    API -->|"POST présigné / contrôle de l'objet"| S3
    API -->|"requête bornée (délai)"| LLM
```

Le service `web` est facultatif dans Compose (profil `web`). Sans image `web-<tag>`, `infra/deploy/Caddyfile.api` répond par un texte statique pour toute route hors API.

### Modules du backend et dépendances

```mermaid
flowchart LR
    R["routes.ts<br/>backend/src/app/routes.ts"] --> AUTH[auth]
    R --> USERS[users]
    R --> PROD[products]
    R --> CAT[categories]
    R --> CONV[conversations]
    R --> MSG[messages]
    R --> MEDIA[media]
    R --> ASSIST[assistant]
    R --> HEALTH[health]
    RT["realtime (Socket.IO)"] --> CONV
    RT --> MSG
    RT --> SESS["sessions + session-events"]
    AUTH --> SESS
    PROD --> MEDIA
    MW["middlewares : requireAuth, validate, quotas,<br/>requireAllowedOrigin, errors, correlationId"] -.-> R
    PRISMA["Prisma (rôle applicatif, sans DDL)"] --> DB[(PostgreSQL)]
    AUTH --> PRISMA
    PROD --> PRISMA
    CONV --> PRISMA
    MSG --> PRISMA
```

## 2. Flux de données

### 2.1 Connexion, session et rafraîchissement (Web)

```mermaid
sequenceDiagram
    autonumber
    participant B as Navigateur (SPA)
    participant CF as CloudFront + WAF
    participant C as Caddy
    participant A as API
    participant D as PostgreSQL
    B->>CF: POST /api/v1/auth/login (e-mail, mot de passe)
    CF->>C: HTTP 80 (liste de préfixes CloudFront)
    C->>A: reverse_proxy backend:3000
    A->>A: quotas, origine autorisée, validation Zod
    A->>D: lecture du compte, création de la session
    A-->>B: jeton d'accès (corps, gardé en mémoire)<br/>+ cookies de rafraîchissement HttpOnly et CSRF
    Note over B,A: 401 : un seul renouvellement partagé<br/>POST /auth/refresh avec X-CSRF-Token
    B->>A: POST /api/v1/auth/refresh (cookie + X-CSRF-Token)
    A->>D: rotation du jeton de rafraîchissement à usage unique
    A-->>B: nouveau jeton d'accès + nouveaux cookies
```

Code : `backend/src/modules/auth/auth.routes.ts`, `backend/src/modules/auth/sessions.service.ts`, `backend/src/modules/auth/csrf.ts`, `web/src/services/api.ts`. La politique complète est dans [docs/backend/session-policy.md](../backend/session-policy.md).

### 2.2 Envoi d'une image d'annonce

```mermaid
sequenceDiagram
    autonumber
    participant B as Navigateur
    participant A as API
    participant S as S3 (privé)
    participant CF as CloudFront
    B->>A: POST /products/:id/images/upload-url (type, taille)
    A-->>B: formulaire POST présigné (expiration courte)
    B->>S: POST direct du fichier (sans cookies)
    B->>A: POST /products/:id/images/:imageId/confirm
    A->>S: contrôle de l'objet, lecture, réencodage (Sharp)
    A->>S: écriture de l'image publiée
    B->>CF: GET /media/... (même origine)
    CF->>S: lecture via Origin Access Control
```

Code : `backend/src/modules/media/media.routes.ts`, `backend/src/modules/media/media.service.ts`, `backend/src/modules/media/media.pipeline.ts`, `infra/main/media.tf`, `web/src/services/api.ts`. L'origine S3 d'envoi entre dans `connect-src` de la CSP par `MEDIA_UPLOAD_ORIGIN` (`web/server.mjs`).

### 2.3 Messagerie temps réel

```mermaid
sequenceDiagram
    autonumber
    participant B1 as Client A
    participant A as API (REST + Socket.IO)
    participant D as PostgreSQL
    participant B2 as Client B
    B1->>A: POST /conversations/:id/messages (clientMessageId)
    A->>A: participant de la conversation ? quota
    A->>D: transaction : message + séquence
    A-->>B1: message canonique (idempotent sur clientMessageId)
    A-->>B2: événement Socket.IO dans la salle de la conversation
    Note over B1,B2: Reprise : GET /conversations/:id/messages (afterSeq ou curseur)<br/>pour combler un trou après une coupure
```

Contrat : [docs/backend/realtime-contract.md](../backend/realtime-contract.md). Code : `backend/src/modules/messages/messages.service.ts`, `backend/src/modules/realtime/messaging.socket.ts`, `web/src/services/realtime.ts`, `web/src/services/messageHistory.ts`.

### 2.4 Assistant

Le client appelle `POST /api/v1/assistant/chat` avec une session. L'API applique les quotas (par IP, par utilisateur, une requête à la fois par utilisateur), valide l'entrée, appelle le fournisseur avec un délai unique (`ASSISTANT_TIMEOUT_MS`), valide la sortie, neutralise les liens et filtre les références de produits. Le fournisseur n'a qu'un outil de lecture sur la base. Détails : [docs/backend/assistant-integration.md](../backend/assistant-integration.md). Code : `backend/src/modules/assistant/assistant.service.ts`, `backend/src/modules/assistant/tools/catalogue.ts`, `backend/src/modules/assistant/providers/registry.ts`.

## 3. Interfaces

| Interface | Protocole | Contrat | Authentification |
|---|---|---|---|
| API REST | HTTPS, JSON, préfixe `/api/v1` | `backend/src/contracts/openapi.yaml`, [docs/backend/api-conventions.md](../backend/api-conventions.md) | Jeton d'accès Bearer ; cookie de rafraîchissement et `X-CSRF-Token` pour `/auth/refresh` et `/auth/logout` du Web ; corps de rafraîchissement pour `/auth/mobile/*` |
| Messagerie temps réel | WSS, Socket.IO sur `/socket.io/` | [docs/backend/realtime-contract.md](../backend/realtime-contract.md) | Jeton d'accès à la connexion, session relue ; déconnexion forcée à la révocation |
| Santé | HTTP GET `/api/v1/health` | `backend/src/modules/health/health.routes.ts` | Aucune (utilisée par Caddy, Compose et le test de fumée) |
| Envoi d'images | HTTPS POST présigné vers S3 | `backend/src/modules/media/media.s3.ts` | Formulaire signé par l'API |
| Lecture d'images | HTTPS GET `/media/*` via CloudFront | `infra/main/media.tf` | Publique, par Origin Access Control |
| Fournisseur d'assistant | HTTPS sortant depuis l'API | `backend/src/modules/assistant/providers/provider.ts` | Clé lue dans SSM Parameter Store, jamais dans le dépôt |
| Déploiement | AWS Systems Manager `SendCommand` | `infra/main/ecr_oidc.tf`, `.github/scripts/ssm-deploy.sh` | OIDC GitHub vers le rôle `marketplace-deploy` |
| Revue IA des PR | Amazon Bedrock Converse | `.github/ai/review.mjs`, `infra/main/ai_review.tf` | OIDC GitHub, événement `pull_request` seulement |

Routes REST principales (extraites de `backend/src/modules/*/*.routes.ts`) :

| Domaine | Routes |
|---|---|
| Authentification | `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/mobile/login`, `/auth/mobile/refresh`, `/auth/mobile/logout` |
| Utilisateur | `GET` et `PATCH /users/me`, `GET /users/me/products` |
| Annonces | `GET` et `POST /products`, `GET`, `PATCH` et `DELETE /products/:id` |
| Images | `POST /products/:id/images/upload-url`, `POST /products/:id/images/:imageId/confirm`, `DELETE /products/:id/images/:imageId` |
| Catégories | `GET /categories` |
| Conversations et messages | `POST` et `GET /conversations`, `GET` et `POST /conversations/:id/messages` |
| Assistant | `POST /assistant/chat` |
| Santé | `GET /health` |

## 4. Frontières de confiance

```mermaid
flowchart LR
    subgraph TB0["Zone non fiable"]
        USER["Utilisateur, navigateur, app mobile<br/>entrées, identifiants d'objet, cookies"]
    end
    subgraph TB1["TB1 : bord"]
        CF["CloudFront + WAF<br/>TLS, limite de débit par IP, règles gérées"]
    end
    subgraph TB2["TB2 : hôte (groupe de sécurité : CloudFront seulement)"]
        CADDY["Caddy"]
        WEB["web (statique)"]
        API["API : authentification, autorisation objet,<br/>validation, quotas"]
    end
    subgraph TB3["TB3 : données (réseau Docker interne)"]
        DB[("PostgreSQL<br/>rôle applicatif sans DDL")]
    end
    subgraph TB4["TB4 : services externes"]
        LLM["Fournisseur d'assistant<br/>(sortie non fiable)"]
        S3["S3 médias"]
    end
    subgraph TB5["TB5 : chaîne de livraison"]
        GH["GitHub Actions"] -->|"OIDC, sans clé stockée"| AWS["Compte AWS"]
    end
    USER -->|HTTPS / WSS| CF
    CF -->|"HTTP 80, liste de préfixes CloudFront"| CADDY
    CADDY --> WEB
    CADDY --> API
    API -->|"rôle applicatif"| DB
    API -->|"délai, validation de sortie"| LLM
    USER -->|"POST présigné, sans cookies"| S3
    API --> S3
```

| Frontière | Ce qui change de côté | Contrôles | Référence |
|---|---|---|---|
| TB0 vers TB1 | Entrées non fiables entrent dans le système | TLS, redirection HTTPS, WAF (limite par IP, jeux de règles AWS gérés), en-têtes de sécurité | `infra/main/cloudfront.tf`, `infra/main/waf.tf` |
| TB1 vers TB2 | Le trafic atteint l'instance | Groupe de sécurité limité à la liste de préfixes CloudFront, aucun port SSH, administration par SSM, `TRUST_PROXY=2` | `infra/main/network.tf`, `infra/deploy/Caddyfile.web` |
| TB2 : navigateur vers SPA | Contenu et script exécutés chez l'utilisateur | CSP `script-src 'self'`, `frame-ancestors 'none'`, jeton en mémoire, rendu texte | `web/server.mjs` |
| TB2 : API | Identité et droits décidés côté serveur | JWT, session relue, filtre propriétaire ou participant, Zod, quotas, CSRF | `backend/src/middlewares/`, `backend/src/modules/auth/` |
| TB2 vers TB3 | Données persistantes | Réseau Docker `internal`, rôle sans DDL, requêtes paramétrées, transactions | `infra/deploy/docker-compose.aws.yml`, [docs/backend/db-roles.md](../backend/db-roles.md) |
| TB2 vers TB4 | Données hors du système | Délai unique, entrée stricte, sortie validée, liens neutralisés, aucune URL cliente suivie | [docs/backend/assistant-integration.md](../backend/assistant-integration.md) |
| TB5 | Code et artefacts entrent en production | OIDC limité à la branche `staging`, ECR à étiquettes immuables, portes Trivy, revue humaine | `infra/main/ecr_oidc.tf`, `.github/workflows/deploy-aws.yml` |

Les scénarios d'attaque par frontière sont analysés dans [docs/backend/stride.md](../backend/stride.md), [docs/web/stride.md](../web/stride.md) et [docs/aws/threat-model-cloud.md](../aws/threat-model-cloud.md). L'index est dans [docs/devsecops/threat-models.md](../devsecops/threat-models.md).

## 5. Déploiement AWS

Région `eu-north-1`. `us-east-1` sert seulement au WAF de portée CloudFront. Une SCP d'organisation bloque GuardDuty, Security Hub, Inspector et Access Analyzer : ils ne sont pas utilisés, la détection repose sur CloudTrail, les filtres de métriques, EventBridge et AWS Config.

```mermaid
flowchart TB
    INT["Internet"] -->|HTTPS| CF
    subgraph US["us-east-1"]
        WAF["WAFv2 (portée CLOUDFRONT)<br/>limite par IP, IP reputation,<br/>Common, KnownBadInputs"]
    end
    subgraph EU["eu-north-1"]
        CF["CloudFront<br/>comportements : défaut, /api/*, /socket.io/*, /media/*"]
        subgraph VPC["VPC dédié, sous-réseau public, sans NAT ni ALB"]
            SG["Groupe de sécurité :<br/>port 80 depuis CloudFront seulement"]
            subgraph EC2["EC2 (IMDSv2, volume chiffré, SSM)"]
                CADDY["caddy"] --> WEB["web"]
                CADDY --> BE["backend"]
                BE --> PG[("db")]
            end
        end
        S3M["S3 media (OAC)"]
        SSMP["SSM Parameter Store<br/>secrets (KMS)"]
        ECR["ECR marketplace-backend<br/>(étiquettes immuables)"]
        CW["CloudWatch Logs + alarmes + tableau de bord"]
        CT["CloudTrail, AWS Config, flux VPC<br/>S3 audit et preuves"]
        SNS["SNS (alertes par e-mail)"]
    end
    WAF -. associée .- CF
    CF -->|"/media/*"| S3M
    CF --> SG --> CADDY
    BE -->|"URL présignées"| S3M
    EC2 -->|"lecture des secrets"| SSMP
    EC2 -->|"pull"| ECR
    EC2 -->|"pilote awslogs"| CW
    CT --> CW --> SNS
```

| Élément | Fichier Terraform |
|---|---|
| VPC, sous-réseau, groupe de sécurité, journaux de flux | `infra/main/network.tf`, `infra/main/monitoring.tf` |
| Instance EC2, profil IAM, groupe de journaux | `infra/main/ec2.tf`, `infra/main/iam_instance.tf` |
| CloudFront, politique d'en-têtes | `infra/main/cloudfront.tf` |
| WAF et journaux WAF | `infra/main/waf.tf` |
| Seau média, CORS d'envoi, accès OAC | `infra/main/media.tf` |
| Secrets (SSM) et clé KMS | `infra/main/ssm_parameters.tf`, `infra/main/kms.tf` |
| ECR, OIDC GitHub, rôle de déploiement, document SSM | `infra/main/ecr_oidc.tf` |
| Rôle de revue IA (Bedrock) | `infra/main/ai_review.tf` |
| CloudTrail, alarmes CIS, EventBridge, SNS | `infra/main/audit.tf` |
| AWS Config, preuves, correctifs SSM, mot de passe IAM | `infra/main/config.tf`, `infra/main/compliance.tf` |
| Alarmes applicatives, tableau de bord, budget | `infra/main/monitoring.tf` |
| État distant | `infra/bootstrap/`, `infra/main/backend.tf` |

Limites assumées : une seule instance et une seule zone de disponibilité, donc pas de haute disponibilité ; le segment CloudFront vers l'instance est en HTTP, protégé par le groupe de sécurité ; la base tourne dans un conteneur sur le même hôte. Ce sont des choix de coût du contexte pédagogique, pas des revendications de production. Coûts et démantèlement : [docs/aws/cost-and-teardown.md](../aws/cost-and-teardown.md). Exploitation : [docs/aws/RUNBOOK.md](../aws/RUNBOOK.md).

Environnement de développement local : `docker-compose.yml` à la racine démarre `db-dev`, `db-test`, `backend`, `web` et `mobile`. Il est distinct de la pile AWS.

## 6. Pipeline CI/CD et sécurité

```mermaid
flowchart LR
    DEV["Développeur<br/>feature/*"] -->|PR vers develop ou staging| PR
    subgraph PR["Pull request"]
        AIR["Revue IA consultative<br/>Bedrock (Converse)<br/>ai-security-review.yml"]
        SAST["Semgrep + lint<br/>sast.yml"]
        CI["ci.yml : tests backend, mobile, web,<br/>intégration, opérations"]
        IAC["iac-security.yml :<br/>Terraform, Trivy config, Checkov"]
    end
    CI --> SEC["SAST SonarQube, SCA npm audit,<br/>Gitleaks, build, Trivy image"]
    PR -->|"revue humaine + fusion"| STG["Branche staging"]
    STG --> DEP
    subgraph DEP["deploy-aws.yml (branche staging)"]
        BS["Build, Trivy (HIGH/CRITICAL bloquants), SBOM CycloneDX"] --> GATE["Attente de tous les contrôles CI partagés"]
        GATE --> PUSH["Push ECR (étiquettes immuables), cosign"]
        PUSH --> SSM["Déploiement par SSM + migrations"]
        SSM --> SMOKE["Test de fumée via CloudFront"]
        SMOKE -->|échec| RB["Retour arrière automatique"]
        SMOKE -->|succès| DAST["ZAP API authentifié + scan actif<br/>porte HIGH hors liste d'autorisation"]
    end
    SCHED["scheduled-security.yml<br/>(quotidien : npm, Trivy, ZAP)"]
    CD["cd.yaml (après CI sur staging ou production) :<br/>build + DAST ZAP + publication GHCR"]
    STG --> CD
```

| Workflow | Déclencheur | Contrôles ou action |
|---|---|---|
| `.github/workflows/ci.yml` | `push` et `pull_request` sur `develop`, `staging`, `production` (et `push` sur `main`) | Tests backend, mobile, Web, intégration, opérations ; SAST SonarQube ; SCA ; Gitleaks ; build ; Trivy sur l'image ; appelle `iac-security.yml` |
| `.github/workflows/sast.yml` | `push` sur `develop`, `staging`, `feature/**` | Semgrep (`.github/semgrep.yml`), lint |
| `.github/workflows/iac-security.yml` | Appelé par la CI et par `push` | Validation Terraform, Trivy config, Checkov |
| `.github/workflows/ai-security-review.yml` | `pull_request` vers `develop` et `staging`, mêmes dépôt seulement | Commentaire unique et consultatif, jamais bloquant ([docs/devsecops/ai-augmented-pipeline.md](../devsecops/ai-augmented-pipeline.md)) |
| `.github/workflows/deploy-aws.yml` | `push` sur `staging` (chemins backend, web, déploiement), `workflow_dispatch` | Build, scan, SBOM, ECR, cosign, SSM, test de fumée, retour arrière, DAST |
| `.github/workflows/cd.yaml` | Fin réussie de la CI sur `staging` ou `production` | Build de l'image, DAST ZAP, publication GHCR |
| `.github/workflows/scheduled-security.yml` | Chaque jour à 04:17 UTC | `npm audit`, Trivy, ZAP |

Authentification vers AWS : aucune clé d'accès n'est stockée dans GitHub. Le déploiement assume le rôle `marketplace-deploy` par OIDC, limité à la branche `staging` du dépôt. La revue IA assume `marketplace-ai-review`, limité aux événements `pull_request` et à l'appel de Bedrock (`infra/main/ecr_oidc.tf`, `infra/main/ai_review.tf`). Le fichier `.github/CODEOWNERS` désigne les relecteurs. Détails du pipeline : [docs/devsecops/ci.md](../devsecops/ci.md).

## 7. Correspondance avec la sécurité

| Sujet | Document |
|---|---|
| OWASP Web Top 10:2025 (Web et backend) | [docs/web/owasp-top10-2025.md](../web/owasp-top10-2025.md) |
| OWASP API Security Top 10:2023 et Web Top 10:2025 (backend) | [docs/backend/owasp-mapping.md](../backend/owasp-mapping.md) |
| STRIDE Web, backend, mobile, cloud | [docs/web/stride.md](../web/stride.md), [docs/backend/stride.md](../backend/stride.md), [docs/anas/](../anas/), [docs/aws/threat-model-cloud.md](../aws/threat-model-cloud.md) |
| Matrice des droits | [docs/backend/security-matrix.md](../backend/security-matrix.md) |
| Contrôles de sécurité AWS | [docs/aws/security-controls-matrix.md](../aws/security-controls-matrix.md) |
| Pipeline augmenté par l'IA | [docs/devsecops/ai-augmented-pipeline.md](../devsecops/ai-augmented-pipeline.md) |
