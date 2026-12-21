# Correspondance OWASP Top 10:2025 du client Web et du backend

Ce document relie chacune des dix catégories de l'[OWASP Top 10:2025](https://owasp.org/Top10/2025/) à des mesures du dépôt pour le client Web (`web/`) et pour le backend (`backend/`). Il réutilise [docs/backend/owasp-mapping.md](../backend/owasp-mapping.md) (côté API), [docs/web/stride.md](stride.md) (menaces du navigateur) et le serveur statique `web/server.mjs` (politique CSP).

## Règles de lecture

- Tous les chemins sont relatifs à la racine du dépôt. Chaque chemin cité existe dans le dépôt à la date de rédaction.
- La colonne « Limite » nomme ce qui n'est pas prouvé. Un risque sans mesure ni test est marqué **ouvert** et n'est pas présenté comme couvert.
- Les tests prouvent un comportement sur un serveur de test ou dans jsdom. Ils ne prouvent pas la configuration d'un déploiement. Les résultats d'exécution sont à joindre depuis la CI (voir [docs/devsecops/ci.md](../devsecops/ci.md)) ; ce document n'en revendique aucun qui ne soit pas relié à une preuve du dépôt.
- Les identifiants `S-`, `T-`, `I-`, `D-`, `E-`, `RISK-` et `RES-` renvoient à [docs/backend/stride.md](../backend/stride.md). Les scénarios du navigateur sont décrits dans [docs/web/stride.md](stride.md).
- Architecture, frontières de confiance et pipeline : [docs/architecture/overview.md](../architecture/overview.md).

## Contrôles transversaux du client Web

| Contrôle | Fichier | Test |
|---|---|---|
| CSP stricte : `default-src 'self'`, `script-src 'self'`, `style-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, `connect-src` limité à l'origine de l'API, à son équivalent `wss:` et à l'origine S3 d'envoi d'images | `web/server.mjs` | `web/server.test.mjs` |
| En-têtes complémentaires : `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (caméra, géolocalisation, micro désactivés), `Cross-Origin-Opener-Policy: same-origin` | `web/server.mjs` | `web/server.test.mjs` |
| Serveur statique en lecture seule : méthodes `GET` et `HEAD` seulement (`405` sinon), chemin résolu sous la racine, octet nul et sortie de racine refusés (`400`), secours SPA réservé aux navigations HTML sans extension | `web/server.mjs` | `web/server.test.mjs` |
| Jeton d'accès conservé en mémoire, jamais dans `localStorage` ; rafraîchissement par cookie `HttpOnly` ; en-tête `X-CSRF-Token` obligatoire sur `/auth/refresh` et `/auth/logout` | `web/src/services/api.ts` | `web/src/services/api.test.ts` |
| Contenu utilisateur rendu comme texte par React, jamais comme HTML | `web/src/app/App.tsx` | `web/src/app/App.test.tsx`, `web/e2e/group-4-security.spec.ts` |
| Image de production : serveur Node sous l'utilisateur `node`, sans outil de compilation | `web/Dockerfile` | Scan Trivy de l'image (`.github/workflows/deploy-aws.yml`) |

## A01:2025 Contrôles d'accès défaillants

| Aspect | Contenu |
|---|---|
| Menace | Substitution d'identifiant d'annonce, de conversation ou de message (BOLA/IDOR), accès à une route privée sans session, élévation de rôle. |
| Backend | Filtre propriétaire (annonces) ou participant (conversations, messages) dans chaque requête, `404` identique pour un objet absent et un objet interdit, `requireAuth` sur chaque route privée, aucun point d'entrée de promotion de rôle. Code : `backend/src/middlewares/requireAuth.ts`, `backend/src/modules/products/products.service.ts`, `backend/src/modules/conversations/conversations.repository.ts`, `backend/src/modules/messages/messages.service.ts`, `backend/src/modules/realtime/messaging.socket.ts`. |
| Client Web | Redirection des routes protégées vers la connexion avec retour limité à une destination interne (`web/src/app/App.tsx`). Le client n'est pas une frontière de confiance : l'API décide des droits. Suppression de la conversation privée et des écouteurs lors d'une déconnexion forcée (`web/src/services/realtime.ts`). |
| Tests | `backend/tests/security/products-bola.test.ts`, `backend/tests/security/conversations-bola.test.ts`, `backend/tests/security/messages-bola.test.ts`, `backend/tests/security/security-matrix.test.ts`, `backend/tests/security/route-inventory.test.ts`, `web/e2e/group-4-security.spec.ts`, `web/src/app/LiveMessages.test.tsx`, `web/src/app/LiveRoutes.test.tsx`, `web/integration/shared-backend.test.ts` (TEAM-REAL-06 : révocation puis refus REST et salle). |
| Preuve | [docs/backend/security-matrix.md](../backend/security-matrix.md), STRIDE Web (substitution d'identifiant). |
| Limite | Les nouvelles routes doivent être rejouées avec deux comptes isolés. Test d'intégration Web/API limité à l'environnement de test partagé. |

## A02:2025 Mauvaise configuration de sécurité

| Aspect | Contenu |
|---|---|
| Menace | CSP élargie par une variable d'environnement, en-têtes absents, CORS trop large, cookies mal attribués, base exposée, privilèges excessifs d'exécution. |
| Backend | Helmet, CORS en liste blanche (origine `null` et `*` refusées au démarrage), cookie `HttpOnly; Secure; SameSite=Strict`, `TRUST_PROXY` contrôlé, configuration validée au démarrage, rôle PostgreSQL applicatif sans DDL. Code : `backend/src/app/createApp.ts`, `backend/src/middlewares/cors.ts`, `backend/src/modules/auth/cookies.ts`, `backend/src/infrastructure/config.ts`, `backend/prisma/sql/app-role.sql`. |
| Client Web | `web/server.mjs` refuse au démarrage une origine d'API ou d'envoi qui n'est pas une origine concrète HTTPS (joker, `;`, `,`, identifiants, chemin, requête ou fragment ; HTTP seulement en boucle locale pour l'API). `web/vite.config.ts` et `web/src/services/api.ts` refusent une configuration d'API distante en HTTP. |
| Infrastructure | CloudFront avec politique d'en-têtes de sécurité (`infra/main/cloudfront.tf`), WAF (`infra/main/waf.tf`), groupe de sécurité limité à la liste de préfixes CloudFront (`infra/main/network.tf`), IMDSv2 obligatoire (`infra/main/ec2.tf`), conteneurs en lecture seule, `cap_drop: ALL` et réseau de données interne (`infra/deploy/docker-compose.aws.yml`). Analyse IaC par Checkov, Trivy config et validation Terraform (`.github/workflows/iac-security.yml`). |
| Tests | `web/server.test.mjs`, `web/config.test.ts`, `web/src/services/api.test.ts` (HTTP distant refusé), `backend/tests/security/headers.test.ts`, `backend/tests/security/cors.test.ts`, `backend/tests/security/startup-config.test.ts`, `backend/tests/security/cookies.test.ts`, `backend/tests/security/trust-proxy.test.ts`, `backend/tests/unit/config.test.ts`, `backend/tests/integration/app-role.test.ts`. |
| Preuve | [docs/backend/db-roles.md](../backend/db-roles.md), [docs/aws/architecture.md](../aws/architecture.md), ZAP en CI (`.github/zap/baseline.yaml`). |
| Limite | La CSP reçue via CloudFront doit être comparée aux origines approuvées sur l'environnement réel. La CSP du Web interdit les styles en ligne : tout futur composant avec `style=` inline échouerait dans le navigateur. **Ouvert (RES-02)** : l'API ne prouve pas elle-même la terminaison TLS. |

## A03:2025 Défaillances de la chaîne d'approvisionnement logicielle

| Aspect | Contenu |
|---|---|
| Menace | Dépendance npm compromise exécutée dans le navigateur ou le serveur, image de base vulnérable, action CI altérée. |
| Mesures | `package-lock.json` verrouillés (`web/package-lock.json`, `backend/package-lock.json`), versions exactes dans `web/package.json`, `npm audit` (`web/package.json`, script `security:audit`), Trivy sur les images (HIGH et CRITICAL bloquants), SBOM CycloneDX, signature cosign sans clé (au mieux) (`.github/workflows/deploy-aws.yml`), actions tierces épinglées par empreinte de commit (`.github/workflows/ci.yml`), Dependabot (`.github/dependabot.yml`), Semgrep (`.github/workflows/sast.yml`, `.github/semgrep.yml`), Gitleaks (`.gitleaks.toml`), veille quotidienne (`.github/workflows/scheduled-security.yml`), analyse SonarQube (`sonar-project.properties`). |
| Revue assistée par IA | Revue de sécurité consultative des pull requests (`.github/workflows/ai-security-review.yml`, `.github/ai/review.mjs`), documentée dans [docs/devsecops/ai-augmented-pipeline.md](../devsecops/ai-augmented-pipeline.md). Elle ne bloque rien. |
| Tests | `backend/tests/security/dependency-advisories.test.ts`, `.github/ai/review-lib.test.mjs`, `.github/scripts/wait-for-ci.test.mjs`. |
| Preuve | [docs/backend/security-register.md](../backend/security-register.md), `docs/backend/evidence/npm-audit-after.json`, `docs/backend/evidence/semgrep-after.json`, `docs/backend/evidence/gitleaks-after.json`. |
| Limite | Le STRIDE Web classe le risque de dépendance compromise comme modéré : un paquet sans avis publié n'est pas détecté. Les modifications transitives doivent être examinées à chaque PR. **Ouvert (RISK-01, T-06)** pour le backend. |

## A04:2025 Défaillances cryptographiques

| Aspect | Contenu |
|---|---|
| Menace | Mot de passe faiblement protégé, jeton rejouable, secret exposé, transport en clair, fuite dans les journaux. |
| Backend | Argon2id (`backend/src/modules/auth/password.ts`), jeton d'accès JWT HS256 avec `iss`, `aud`, `exp` et algorithme imposé (`backend/src/modules/auth/tokens.ts`), refresh stocké haché, secrets lus dans l'environnement et refusés s'ils sont des valeurs d'exemple en production (`backend/src/infrastructure/config.ts`), journaux expurgés (`backend/src/infrastructure/logger.ts`). |
| Client Web | HTTPS imposé hors boucle locale pour l'API et pour l'envoi d'images (`web/src/services/api.ts`, `web/server.mjs`), WSS pour la messagerie (`web/server.mjs`), envoi présigné sans cookies (`credentials: 'omit'`, `referrerPolicy: 'no-referrer'`, `web/src/services/api.ts`), aucun secret dans le bundle (`web/.env.example` ne contient que des valeurs publiques). |
| Infrastructure | CloudFront redirige vers HTTPS (`infra/main/cloudfront.tf`), secrets dans SSM Parameter Store chiffré par KMS (`infra/main/ssm_parameters.tf`, `infra/main/kms.tf`), volumes chiffrés (`infra/main/ec2.tf`), buckets S3 chiffrés (`infra/main/media.tf`, `infra/main/audit.tf`). |
| Tests | `backend/tests/unit/password.test.ts`, `backend/tests/unit/tokens.test.ts`, `backend/tests/unit/config.test.ts`, `backend/tests/security/auth-secrets.test.ts`, `backend/tests/security/log-redaction.test.ts`, `web/src/services/api.test.ts`, `web/src/services/media.test.ts` (URL d'envoi non HTTPS refusée), `web/server.test.mjs`. |
| Preuve | [docs/backend/session-policy.md](../backend/session-policy.md), Gitleaks (`docs/backend/evidence/gitleaks-after.json`). |
| Limite | **Ouvert (RES-01)** : aucune rotation planifiée du secret JWT. Le segment CloudFront vers l'instance est en HTTP (port 80), limité par le groupe de sécurité à la liste de préfixes CloudFront ; il n'est pas chiffré. |

## A05:2025 Injection

| Aspect | Contenu |
|---|---|
| Menace | Injection SQL, injection HTML ou de script (XSS) via annonces, messages ou réponses de l'assistant, injection d'invite dans l'assistant. |
| Backend | Accès Prisma paramétré, requête brute `set_config` paramétrée, tri et curseur en liste blanche, schémas Zod stricts, caractères de contrôle refusés. Code : `backend/src/modules/products/products.repository.ts`, `backend/src/modules/products/products.schemas.ts`, `backend/src/middlewares/validate.ts`, `backend/src/contracts/pagination.ts`. Assistant : sortie validée, liens neutralisés, un seul outil de lecture (`backend/src/modules/assistant/assistant.service.ts`, `backend/src/modules/assistant/tools/catalogue.ts`). |
| Client Web | Rendu texte React, validation Zod des réponses de l'API (`web/src/domain.ts`), chemins d'API validés par expression régulière (`safePath` dans `web/src/services/api.ts`), seules les URL d'image `/media/` de même origine sont conservées (`web/src/services/media.test.ts`), CSP `script-src 'self'` sans `unsafe-inline`. |
| Tests | `backend/tests/security/products-injection.test.ts`, `backend/tests/unit/validate.test.ts`, `backend/tests/integration/validation.test.ts`, `backend/tests/assistant/security/chat-security.test.ts`, `web/src/app/App.test.tsx` (rendu comme texte, jamais comme balisage actif), `web/e2e/group-4-security.spec.ts`, `web/src/domain.test.ts`, `web/server.test.mjs`. |
| Preuve | STRIDE Web (injection HTML), `docs/backend/evidence/semgrep-after.json`. |
| Limite | Semgrep ignore le dossier `backend/tests/`. Tout composant futur qui interprète du HTML doit être testé dans un navigateur réel (risque modéré noté au STRIDE Web). |

## A06:2025 Conception non sécurisée

| Aspect | Contenu |
|---|---|
| Menace | Absence de limite sur les flux sensibles, session mal conçue, rejeu d'une requête, réponse tardive qui restaure une session fermée. |
| Backend | Politique de session écrite (accès de 600 s, refresh à usage unique, rotation et révocation par famille), quotas par IP, par compte et par utilisateur, CSRF par double soumission sur les routes à cookie. Code : `backend/src/modules/auth/sessions.service.ts`, `backend/src/modules/auth/csrf.ts`, `backend/src/middlewares/quotas.ts`, `backend/src/middlewares/rateLimit.ts`, `backend/src/modules/messages/messages.quota.ts`, `backend/src/modules/assistant/assistant.quota.ts`. Modèles de menaces : [docs/devsecops/threat-models.md](../devsecops/threat-models.md). |
| Client Web | Renouvellement de session mutualisé et compteur de session pour ignorer une réponse tardive, délai d'attente de 10 s par requête, aucun rejeu automatique de l'assistant, identifiant `clientMessageId` stable pour l'idempotence des envois, historique de messages reconstruit sans trou (`web/src/services/api.ts`, `web/src/services/messageHistory.ts`). |
| Tests | `backend/tests/integration/sessions.test.ts`, `backend/tests/security/quotas.test.ts`, `backend/tests/security/csrf-origin.test.ts`, `backend/tests/unit/csrf.test.ts`, `web/src/services/api.test.ts`, `web/src/services/messageHistory.test.ts`, `web/src/app/LiveMessages.test.tsx`. |
| Preuve | [docs/backend/session-policy.md](../backend/session-policy.md), [docs/web/stride.md](stride.md). |
| Limite | **Ouvert (RISK-03, RES-03)** : seuils de quotas provisoires, compteurs en mémoire (une seule instance), pas de limite de connexions Socket.IO par IP. Quotas multipliés par 50 sur le staging (`QUOTA_MULTIPLIER` dans `infra/deploy/docker-compose.aws.yml`) pour le scan ZAP actif : risque accepté, la valeur par défaut de production est 1. |

## A07:2025 Défaillances d'authentification

| Aspect | Contenu |
|---|---|
| Menace | Énumération de comptes, force brute, vol de session, rejeu de refresh, usurpation d'identité via cookie. |
| Backend | Connexion à réponse identique pour un compte connu ou inconnu, quotas par IP et par couple compte/IP, jeton de rafraîchissement à usage unique avec rotation, révocation en cascade, session relue en base, routes mobiles séparées. Code : `backend/src/modules/auth/auth.service.ts`, `backend/src/modules/auth/auth.routes.ts`, `backend/src/modules/auth/cookies.ts`, `backend/src/modules/auth/csrf.ts`, `backend/src/middlewares/requireAllowedOrigin.ts`, `backend/src/middlewares/requireAuth.ts`. |
| Client Web | Connexion et inscription validées avant appel (longueur de mot de passe comptée comme le serveur, en points de code Unicode), jeton d'accès en mémoire, cookie de rafraîchissement inaccessible au script, déconnexion qui invalide la session côté serveur et ferme les sockets, destination de retour interne uniquement (`web/src/app/App.tsx`, `web/src/domain.ts`, `web/src/services/api.ts`). |
| Tests | `backend/tests/security/auth-abuse.test.ts`, `backend/tests/security/auth-tokens.test.ts`, `backend/tests/security/realtime-auth.test.ts`, `backend/tests/integration/auth-login.test.ts`, `backend/tests/integration/auth-refresh-logout.test.ts`, `web/src/app/App.test.tsx`, `web/src/app/LiveRoutes.test.tsx`, `web/src/services/api.test.ts`, `web/e2e/group-4-security.spec.ts`. |
| Preuve | [docs/backend/session-policy.md](../backend/session-policy.md), STRIDE (S-01 à S-06). |
| Limite | Un script actif dans la page peut encore émettre des requêtes authentifiées tant que le jeton en mémoire est valide (risque modéré du STRIDE Web). **Ouvert (RES-01)**. Pas d'authentification multifacteur. |

## A08:2025 Défaillances d'intégrité des logiciels ou des données

| Aspect | Contenu |
|---|---|
| Menace | Migration altérée, image non vérifiée, fichier téléversé déguisé, contrat client/serveur divergent. |
| Backend | Migrations versionnées appliquées par un rôle propriétaire distinct de l'application (`backend/prisma/migrations/20261124171536_init/migration.sql`, `backend/prisma/migrations/20261201090000_product_images/migration.sql`, `infra/deploy/migrate.Dockerfile`), clés étrangères `ON DELETE RESTRICT`, contraintes CHECK, contrat OpenAPI comparé aux routes (`backend/src/contracts/openapi.yaml`). Images : le serveur confirme l'objet S3 puis le réencode avec Sharp et borne les pixels (`backend/src/modules/media/media.service.ts`, `backend/src/modules/media/media.pipeline.ts`). |
| Client Web | Contrôle du type et de la taille avant envoi, formulaire présigné avec le fichier en dernier champ, confirmation obligatoire avant publication (`web/src/services/api.ts`). Les réponses de l'API sont validées par des schémas Zod (`web/src/domain.ts`). |
| Pipeline | Images construites une fois, scannées puis poussées dans ECR avec étiquettes immuables, SBOM CycloneDX, attestation cosign sans clé, déploiement par SSM avec retour arrière automatique en cas d'échec du test de fumée (`.github/workflows/deploy-aws.yml`, `.github/scripts/ssm-deploy.sh`, `infra/deploy/deploy.sh`). |
| Tests | `backend/tests/integration/migrations.test.ts`, `backend/tests/integration/db-constraints.test.ts`, `backend/tests/integration/product-images.test.ts`, `backend/tests/unit/openapi.test.ts`, `backend/tests/security/route-inventory.test.ts`, `web/src/services/media.test.ts`, `web/src/domain.test.ts`, `web/integration/shared-backend.test.ts`. |
| Preuve | STRIDE Web (téléversement), [docs/aws/architecture.md](../aws/architecture.md). |
| Limite | La signature cosign est « au mieux » et sa vérification à l'exécution n'est pas imposée au déploiement : non revendiquée comme contrôle d'admission. L'expiration du formulaire présigné et l'inaccessibilité du fichier brut sur S3 sont à contrôler sur l'environnement réel. |

## A09:2025 Défaillances de journalisation et d'alerte

| Aspect | Contenu |
|---|---|
| Menace | Attaque non détectée, journaux contenant des secrets, absence de corrélation, absence d'alerte sur les abus. |
| Backend | Journaux JSON avec identifiant de corrélation, événements `security.*` et `auth.*` sans mot de passe, jeton, cookie ni corps de message. Code : `backend/src/infrastructure/logger.ts`, `backend/src/middlewares/correlationId.ts`, `backend/src/modules/auth/session-events.ts`. |
| Client Web | L'erreur affichée porte un identifiant de requête (`X-Request-Id`) et un délai de reprise, sans corps ni détail technique (`web/src/services/api.ts`, `web/src/services/realtime.ts`) : l'utilisateur peut citer la référence au support sans exposer de donnée. |
| Infrastructure | Journaux des conteneurs vers CloudWatch Logs (pilote `awslogs`, `infra/deploy/docker-compose.aws.yml`), CloudTrail et filtres de métriques CIS avec alarmes SNS (`infra/main/audit.tf`), alarmes applicatives, journaux de flux VPC, tableau de bord et budget (`infra/main/monitoring.tf`), journaux WAF (`infra/main/waf.tf`), règles AWS Config (`infra/main/config.tf`). GuardDuty, Security Hub et Inspector sont bloqués par une SCP d'organisation : les filtres de métriques et les règles EventBridge les remplacent. |
| Tests | `backend/tests/security/log-hygiene.test.ts`, `backend/tests/security/log-redaction.test.ts`, `backend/tests/security/correlation-id.test.ts`, `backend/tests/security/messaging-logs.test.ts`, `web/src/services/realtime.test.ts` (code d'erreur stable et référence de corrélation). |
| Preuve | `docs/devsecops/evidence/` (exports de surveillance), [docs/aws/architecture.md](../aws/architecture.md). |
| Limite | **Ouvert (RISK-02, R-03)** : les refus Socket.IO ne sont pas journalisés. Aucun journal côté navigateur n'est collecté. La rétention et l'accès aux journaux ne sont pas prouvés par des tests. Les alarmes CIS restent évaluées à fréquence horaire d'après les exports d'évidence. |

## A10:2025 Mauvaise gestion des conditions exceptionnelles

| Aspect | Contenu |
|---|---|
| Menace | Fuite d'information par message d'erreur, panne de la base qui fait tomber le service, état incohérent après échec, arrêt brutal, saturation par répétition. |
| Backend | Gestionnaire d'erreurs central au corps neutre, erreurs Prisma traduites, transaction pour l'envoi de message, `503` neutre si la base est indisponible, arrêt propre sur SIGTERM et SIGINT, délai d'instruction de 3 s sur la recherche. Code : `backend/src/middlewares/errors.ts`, `backend/src/infrastructure/prismaErrors.ts`, `backend/src/app/lifecycle.ts`, `backend/src/modules/messages/messages.repository.ts`, `backend/src/contracts/errors.ts`. |
| Client Web | Messages d'erreur génériques par code HTTP (`messageFor` dans `web/src/services/api.ts`), échec de chargement jamais présenté comme un résultat vide avec bouton de reprise explicite, brouillon et clé de message conservés après un refus de quota, serveur statique qui renvoie des erreurs `400` et `404` en `text/plain` avec `nosniff` (`web/server.mjs`). |
| Tests | `backend/tests/security/error-leak.test.ts`, `backend/tests/security/validation-leak.test.ts`, `backend/tests/integration/errors.test.ts`, `backend/tests/integration/db-unavailable.test.ts`, `backend/tests/integration/transaction-rollback.test.ts`, `backend/tests/integration/shutdown.test.ts`, `web/src/app/App.test.tsx`, `web/src/app/LiveMessages.test.tsx`, `web/src/services/messageHistory.test.ts`, `web/server.test.mjs`. |
| Preuve | STRIDE Web (erreur ou cache partagé), [docs/backend/operations-guide.md](../backend/operations-guide.md). |
| Limite | Une seule instance et pas de haute disponibilité (EC2 unique, voir [docs/architecture/overview.md](../architecture/overview.md)). Les délais du client ne bornent pas le travail du serveur. La politique de cache des réponses privées de l'API est à vérifier séparément au niveau CloudFront. |

## Synthèse

| Catégorie | Couverture dans le dépôt | Éléments ouverts |
|---|---|---|
| A01 Contrôles d'accès | Tests de sécurité du backend, redirections du client | Rejeu avec deux comptes après chaque évolution de contrat |
| A02 Configuration | Serveur statique, CloudFront, WAF, groupe de sécurité, Compose durci | RES-02, comparaison de la CSP reçue |
| A03 Chaîne logicielle | Verrouillage, audit, Trivy, SBOM, Semgrep, Gitleaks, revue IA | RISK-01, T-06 |
| A04 Cryptographie | Argon2id, HTTPS, KMS, journaux expurgés | RES-01, segment CloudFront vers instance en HTTP |
| A05 Injection | Prisma paramétré, Zod, rendu texte, CSP | Composants HTML futurs |
| A06 Conception | Politique de session, quotas, idempotence | RISK-03, RES-03 |
| A07 Authentification | Rotation, révocation, CSRF, jeton en mémoire | RES-01, pas de multifacteur |
| A08 Intégrité | Migrations, réencodage d'images, ECR immuable, SBOM | Vérification de signature non imposée |
| A09 Journalisation | Journaux structurés, CloudTrail, alarmes | RISK-02, alertes sur abus |
| A10 Conditions exceptionnelles | Gestion centrale des erreurs, transactions, arrêt propre | Pas de haute disponibilité |
