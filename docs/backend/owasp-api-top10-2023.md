# OWASP API Security Top 10 (2023) : cartographie du backend

Ce document relie chaque risque de l'[OWASP API Security Top 10:2023](https://owasp.org/API-Security/editions/2023/en/0x11-t10/) aux contrôles réels du backend RetroMarket, au test qui les prouve et à l'outil du pipeline qui les surveille. Il reprend et resserre [owasp-mapping.md](owasp-mapping.md), qui conserve le détail historique et la correspondance Web Top 10:2025.

Règles de lecture :
- Tous les chemins sont relatifs à la racine du dépôt et existent. Les tests cités sont des noms `it(...)` réels.
- **Couvert** : contrôle en place et prouvé par un test automatisé exécuté en CI. **Partiel** : contrôle en place avec une limite connue et écrite. **Hors périmètre** : risque sans objet dans ce système, avec la raison.
- Outils du pipeline : Vitest backend (`.github/workflows/ci.yml`, job tests sur PostgreSQL isolé), Semgrep (`.github/workflows/sast.yml`, règles `p/owasp-top-ten` et `.github/semgrep.yml`), SonarQube (`ci.yml`, job SAST), SCA `npm audit` (`ci.yml`, job `SCA - backend`), Gitleaks (`ci.yml`), Trivy image (`ci.yml` et `deploy-aws.yml`), ZAP authentifié sur le contrat OpenAPI (`deploy-aws.yml`, job `DAST (authenticated ZAP)`).

## Synthèse

| Risque | Thème du cours | État |
|---|---|---|
| API1 Autorisation au niveau objet (BOLA) | Autorisation, contrôle d'accès | Couvert |
| API2 Authentification défaillante | Authentification | Couvert |
| API3 Autorisation au niveau des propriétés | Validation des entrées, exposition des données | Couvert |
| API4 Consommation de ressources non restreinte | Protection contre les abus | Partiel |
| API5 Autorisation au niveau des fonctions | Autorisation, contrôle d'accès | Couvert |
| API6 Accès non restreint aux flux sensibles | Protection contre les abus | Partiel |
| API7 SSRF | Consommation sortante | Couvert |
| API8 Mauvaise configuration de sécurité | Exposition des données, configuration | Partiel |
| API9 Gestion incomplète de l'inventaire | Inventaire (OpenAPI) | Couvert |
| API10 Consommation non sûre des API | Gemini, S3 | Couvert |

Bilan : **7 Couvert, 3 Partiel, 0 Hors périmètre.**

## Détail par risque

### API1 Broken Object Level Authorization
| Élément | Contenu |
|---|---|
| Risque | Un utilisateur lit ou modifie l'annonce, la conversation ou le message d'un autre en changeant un identifiant. |
| Contrôles | Filtre propriétaire (annonces) ou participant (conversations, messages) dans chaque requête Prisma ; réponse `404` identique à un identifiant inconnu ; l'admin est traité comme un tiers. `backend/src/modules/products/products.service.ts`, `backend/src/modules/conversations/conversations.repository.ts`, `backend/src/modules/messages/messages.service.ts`, `backend/src/modules/realtime/messaging.socket.ts`, `backend/src/modules/media/media.service.ts` |
| Tests | `backend/tests/security/products-bola.test.ts` (« B gets 404, not 409, with a stale version: no hint that the listing exists »), `backend/tests/security/conversations-bola.test.ts` (« lists only the conversations the caller takes part in; C and the admin see none »), `backend/tests/security/messages-bola.test.ts` (« C replaying B's clientMessageId learns nothing »), `backend/tests/integration/product-images.test.ts` (« issues a presigned upload for the owner only and never echoes a key »), `backend/tests/security/security-matrix.test.ts` |
| Pipeline | Vitest backend ; ZAP authentifié (scan API avec session sur `/api/v1`) |
| État | **Couvert** |

### API2 Broken Authentication
| Élément | Contenu |
|---|---|
| Risque | Vol, falsification ou rejeu de jetons ; force brute sur la connexion. |
| Contrôles | JWT d'accès HS256 de 600 s (`iss`, `aud`, `exp`, algorithme imposé) relu contre la session en base : `backend/src/modules/auth/tokens.ts`, `backend/src/middlewares/requireAuth.ts`. Refresh opaque à usage unique, haché SHA-256, rotation par famille et révocation en cas de réutilisation : `backend/src/modules/auth/sessions.service.ts`, `backend/src/modules/auth/sessions.repository.ts`. Mots de passe Argon2id : `backend/src/modules/auth/password.ts`. **Web** : accès gardé en mémoire (`web/src/services/api.ts`), refresh en cookie `HttpOnly; Secure; SameSite=Strict` (`backend/src/modules/auth/cookies.ts`) plus CSRF à double soumission et contrôle d'`Origin` (`backend/src/modules/auth/csrf.ts`, `backend/src/middlewares/requireAllowedOrigin.ts`). **Mobile** : routes `/auth/mobile/*` sans cookie, refresh dans le corps, stocké dans SecureStore côté client (`backend/src/modules/auth/auth.routes.ts`, voir [docs/mobile](../mobile/owasp-mobile-top10-2024.md)). Socket.IO authentifié par le même jeton. Politique complète : [session-policy.md](session-policy.md). |
| Tests | `backend/tests/security/auth-tokens.test.ts` (« refuses a tampered payload (sub switched to another user) »), `backend/tests/integration/sessions.test.ts` (« reuse after the grace window revokes the whole family »), `backend/tests/security/cookies.test.ts` (« production sets, re-sets and clears the cookies with the same Secure/SameSite/Path/HttpOnly flags as test »), `backend/tests/security/csrf-origin.test.ts` (« refuses an allowed Origin without X-CSRF-Token »), `backend/tests/security/auth-abuse.test.ts`, `backend/tests/security/realtime-auth.test.ts`, `backend/tests/unit/password.test.ts`, `web/src/services/api.test.ts` (« keeps access tokens in memory and rejects whitespace-bearing tokens ») |
| Pipeline | Vitest backend et web ; Semgrep (`p/secrets`, `p/nodejs`) ; Gitleaks sur l'historique ; ZAP authentifié |
| État | **Couvert**. Limite écrite (RES-01 de [stride.md](stride.md)) : pas de rotation planifiée du secret JWT ; un jeton d'accès volé reste valable au plus 600 s ou jusqu'à révocation de la session. |

### API3 Broken Object Property Level Authorization
| Élément | Contenu |
|---|---|
| Risque | Mass assignment (rôle, vendeur, statut forgés) ou fuite de champs privés dans les réponses. |
| Contrôles | Entrée : schémas Zod stricts, clé inconnue refusée, `validate()` sur chaque route : `backend/src/middlewares/validate.ts`, `backend/src/modules/*/*.schemas.ts` (ex. `backend/src/modules/products/products.schemas.ts`, `backend/src/modules/auth/auth.schemas.ts`). Sortie : DTO en liste blanche, jamais le hash du mot de passe, l'e-mail du vendeur ou la session : `backend/src/contracts/dto.ts`. |
| Tests | `backend/tests/unit/dto.test.ts` (« never exposes private columns, even ones added to the row later »), `backend/tests/security/products-exposure.test.ts` (« exposes exactly the documented fields and never the seller’s email, hash, role or session »), `backend/tests/security/products-bola.test.ts` (« cannot transfer a listing by forging sellerId, status or currency in PATCH »), `backend/tests/unit/validate.test.ts`, `backend/tests/integration/validation.test.ts`, `backend/tests/security/conversations-exposure.test.ts` |
| Pipeline | Vitest backend ; SonarQube ; ZAP authentifié |
| État | **Couvert** |

### API4 Unrestricted Resource Consumption
| Élément | Contenu |
|---|---|
| Risque | Épuisement CPU, mémoire, base ou budget LLM par des requêtes trop nombreuses ou trop lourdes. |
| Contrôles | Corps JSON limité à 64 Kio et `Content-Type` imposé : `backend/src/middlewares/serializedBodyLimit.ts`, `backend/src/middlewares/requireJsonBody.ts`. Pagination plafonnée à 100 : `backend/src/contracts/pagination.ts`. Quotas HTTP avec `429` et `Retry-After` : `backend/src/middlewares/quotas.ts`, `backend/src/middlewares/rateLimit.ts`. Quotas de messages (HTTP et Socket.IO) : `backend/src/modules/messages/messages.quota.ts`. Quotas et délai de l'assistant : `backend/src/modules/assistant/assistant.quota.ts`. Multiplicateur `QUOTA_MULTIPLIER` borné de 1 à 1000 et validé au démarrage : `backend/src/infrastructure/config.ts`. En périphérie (staging) : règle WAF `rate-limit-per-ip` par IP sur 5 min, `infra/main/waf.tf`, valeur 20000 dans `infra/main/variables.tf`. |
| Tests | `backend/tests/security/quotas.test.ts` (« DEFAULT_QUOTA_LIMITS holds the decided values », « each flow announces its production limit and window in RateLimit-Policy »), `backend/tests/unit/quota-multiplier.test.ts`, `backend/tests/unit/message-quota.test.ts`, `backend/tests/unit/pagination.test.ts`, `backend/tests/integration/products-search-timeout.test.ts`, `backend/tests/security/write-routes-bodies.test.ts`, `backend/tests/assistant/integration/chat-resilience.test.ts` |
| Pipeline | Vitest backend ; Trivy IaC et Checkov (`.github/workflows/iac-security.yml`) pour la configuration WAF ; contrôle « DAST validity » de `deploy-aws.yml` (le runner ZAP ne doit pas être bloqué par le WAF) |
| État | **Partiel**. Compteurs en mémoire d'une seule instance, seuils non mesurés en charge (RISK-03), pas de limite de connexions Socket.IO par IP. La valeur WAF 20000 est relevée pour laisser passer le scan ZAP de staging ; c'est un risque accepté, la production doit revenir à une valeur basse (commentaire de `infra/main/variables.tf`). |

### API5 Broken Function Level Authorization
| Élément | Contenu |
|---|---|
| Risque | Un utilisateur appelle une fonction réservée (admin, compte d'autrui) ou une route privée sans session. |
| Contrôles | Refus par défaut ; `requireAuth` sur toute route privée ; aucun endpoint de promotion de rôle ; rôle fixé côté serveur. `backend/src/middlewares/requireAuth.ts`, `backend/src/app/routes.ts`. Matrice des rôles : [security-matrix.md](security-matrix.md). |
| Tests | `backend/tests/security/security-matrix.test.ts`, `backend/tests/security/route-inventory.test.ts`, `backend/tests/integration/require-auth.test.ts`, `backend/tests/security/products-bola.test.ts` (« requires a session before anything else »), `backend/tests/integration/users-me.test.ts` |
| Pipeline | Vitest backend (dont `backend/tests/security/security-matrix-doc.test.ts`, qui compare la matrice documentée aux tests) ; ZAP authentifié |
| État | **Couvert** |

### API6 Unrestricted Access to Sensitive Business Flows
| Élément | Contenu |
|---|---|
| Risque | Automatisation de l'inscription, de la connexion, de la publication d'annonces ou du spam de messages. |
| Contrôles | Quotas séparés par flux (inscription, connexion par IP et par compte, création d'annonce, de conversation, de message, assistant), comptés avant la validation : `backend/src/middlewares/quotas.ts`, `backend/src/app/routes.ts`, `backend/src/modules/auth/auth.routes.ts`, `backend/src/modules/messages/messages.quota.ts`, `backend/src/modules/assistant/assistant.quota.ts`. Réponse `429` neutre, identique pour un compte connu ou inconnu. |
| Tests | `backend/tests/security/auth-abuse.test.ts` (« the 429 is neutral: same body for a known and an unknown account, no cookie, no session », « counts malformed attempts too (the limiter runs before validation) »), `backend/tests/security/quotas.test.ts`, `backend/tests/integration/client-flows-quotas.test.ts`, `backend/tests/security/messages-bola.test.ts` (« C's refused sends consume no quota ») |
| Pipeline | Vitest backend ; WAF staging en périphérie |
| État | **Partiel**. Seuils provisoires non mesurés (RISK-03) ; pas de CAPTCHA ni de détection de bots, hors du périmètre académique. |

### API7 Server Side Request Forgery
| Élément | Contenu |
|---|---|
| Risque | L'API télécharge une URL fournie par le client et atteint un service interne (métadonnées cloud, réseau privé). |
| Contrôles | Aucune requête sortante vers une URL utilisateur dans `backend/src`. Les images passent par un POST S3 présigné : le client envoie directement à S3, l'API ne fait qu'un `HEAD` sur une clé qu'elle a générée (`backend/src/modules/media/media.service.ts`, `backend/src/modules/media/media.s3.ts`). L'assistant n'a qu'un outil de lecture en base (`backend/src/modules/assistant/tools/catalogue.ts`). |
| Tests | `backend/tests/integration/product-images.test.ts` (« issues a presigned upload for the owner only and never echoes a key »), `backend/tests/unit/media-s3-head.test.ts` (« treats 404 as a missing object »), `backend/tests/assistant/security/chat-security.test.ts` (« refuses unknown tools, executes nothing and logs the refusal ») |
| Pipeline | Semgrep (`p/nodejs`, `p/owasp-top-ten`) ; SonarQube |
| État | **Couvert** (par conception : aucun connecteur sortant piloté par le client). |

### API8 Security Misconfiguration
| Élément | Contenu |
|---|---|
| Risque | En-têtes absents, CORS permissif, cookies faibles, erreurs bavardes, secrets d'exemple en production. |
| Contrôles | Helmet (CSP d'API, HSTS en production), `x-powered-by` retiré : `backend/src/app/createApp.ts`. CORS en liste blanche, `*` et `null` refusés : `backend/src/middlewares/cors.ts`. Configuration Zod validée au démarrage, secrets d'exemple refusés en production : `backend/src/infrastructure/config.ts`. Catalogue d'erreurs neutre, sans pile ni détail interne : `backend/src/middlewares/errors.ts`, `backend/src/contracts/errors.ts`, `backend/src/infrastructure/prismaErrors.ts`. Journaux expurgés : `backend/src/infrastructure/logger.ts`. TLS terminé par CloudFront puis Caddy (`infra/deploy/Caddyfile.api`). |
| Tests | `backend/tests/security/headers.test.ts` (« sends HSTS for one year with includeSubDomains (no preload) when NODE_ENV=production »), `backend/tests/security/cors.test.ts`, `backend/tests/security/startup-config.test.ts`, `backend/tests/security/error-leak.test.ts`, `backend/tests/security/validation-leak.test.ts`, `backend/tests/unit/error-catalogue.test.ts`, `backend/tests/security/log-redaction.test.ts`, `backend/tests/security/trust-proxy.test.ts` |
| Pipeline | ZAP authentifié (scan API et scan actif sur staging, alertes HIGH bloquantes, liste d'exceptions `.github/zap/allowlist.json`) ; Trivy IaC et Checkov ; Trivy image ; SonarQube |
| État | **Partiel**. Le triage DAST ([triage.md](../devsecops/evidence/dast/triage.md)) laisse ouverte l'attribution de 146 réponses HTML (alerte ZAP 100001), probablement produites par le WAF, à confirmer au prochain déploiement. |

### API9 Improper Inventory Management
| Élément | Contenu |
|---|---|
| Risque | Routes non documentées, anciennes versions ou endpoints de test exposés. |
| Contrôles | API versionnée sous `/api/v1` ; contrat `backend/src/contracts/openapi.yaml` comparé aux routes réellement montées (`backend/src/app/routes.ts`). Le scan ZAP API est piloté par ce même contrat (`.github/zap/prepare_contract.py`). |
| Tests | `backend/tests/security/route-inventory.test.ts` (« every mounted route is documented and every documented operation is mounted », « the walk sees a stray route added to the API router »), `backend/tests/unit/openapi.test.ts`, `backend/tests/unit/openapi-examples.test.ts` |
| Pipeline | Vitest backend ; ZAP authentifié sur le contrat OpenAPI |
| État | **Couvert** |

### API10 Unsafe Consumption of APIs
| Élément | Contenu |
|---|---|
| Risque | Faire confiance à la réponse d'un service tiers (LLM Gemini, S3) et l'exécuter ou la renvoyer telle quelle. |
| Contrôles | La sortie de Gemini est du JSON non fiable, analysé puis validé par `providerProposalSchema` (`z.strictObject`) avant tout usage : `backend/src/modules/assistant/providers/gemini-provider.ts`, `backend/src/modules/assistant/providers/provider.ts`, `backend/src/modules/assistant/assistant.service.ts`. Un seul outil, arguments validés, au plus deux appels exécutés, liens neutralisés, références produit filtrées, délai unique, `503` neutre en cas de panne. Clé Gemini privée côté serveur. S3 : seule une réponse `HEAD` sur une clé générée par l'API est lue (`backend/src/modules/media/media.s3.ts`). Détail : [assistant-integration.md](assistant-integration.md). |
| Tests | `backend/tests/assistant/unit/gemini-provider.test.ts` (« refuses malformed JSON and HTTP failures without returning provider error content »), `backend/tests/assistant/security/chat-security.test.ts` (« executes at most two of five proposed calls », « does not execute a call with extra arguments », « indirect injection in a product description still runs the search only »), `backend/tests/assistant/integration/chat-resilience.test.ts`, `backend/tests/unit/media-s3-head.test.ts` |
| Pipeline | Vitest backend ; Semgrep ; revue IA de sécurité des PR (`.github/workflows/ai-security-review.yml`) |
| État | **Couvert**. La correspondance OWASP LLM Top 10 relève de [docs/ai/security.md](../ai/security.md). |

## Preuves
- Tests automatisés et résultats CI : [docs/devsecops/evidence/tests/README.md](../devsecops/evidence/tests/README.md).
- Triage DAST (ZAP authentifié sur staging) : [docs/devsecops/evidence/dast/triage.md](../devsecops/evidence/dast/triage.md).
- SAST (Semgrep, SonarQube) : [docs/devsecops/evidence/sast/README.md](../devsecops/evidence/sast/README.md).
- WAF de staging : [docs/devsecops/evidence/exports/waf.md](../devsecops/evidence/exports/waf.md).
- Backend : [owasp-mapping.md](owasp-mapping.md) (API Top 10 et Web Top 10:2025 détaillés), [stride.md](stride.md) (menaces et risques ouverts RISK-xx, RES-xx), [security-matrix.md](security-matrix.md), [security-register.md](security-register.md), [session-policy.md](session-policy.md), [api-conventions.md](api-conventions.md).
- Mobile : [docs/mobile/owasp-mobile-top10-2024.md](../mobile/owasp-mobile-top10-2024.md).
