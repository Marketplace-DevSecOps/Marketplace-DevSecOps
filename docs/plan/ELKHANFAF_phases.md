# Plan d'exécution — ELKHANFAF Mohamed (Back-end Express.js & sécurité API)

Source : `docs/responsibilities/Khanfaf_ELKHANFAF.md`. Chaque phase est lancée par la commande « do next ».
Statuts : `[ ]` à faire, `[~]` en cours, `[x]` terminé.

## Décisions techniques (à confirmer avant la phase 1)

- Code dans `backend/` (arborescence de la section 6 du cahier des charges).
- Node.js 24 LTS, TypeScript strict, Express 5, Prisma, PostgreSQL 16 via Docker Compose (base `dev` + base `test` isolée).
- Zod (validation), Helmet, CORS, pino (logs JSON expurgés), argon2 (Argon2id), jose (JWT), express-rate-limit, Socket.IO.
- Tests : Vitest + Supertest sur PostgreSQL réel. Lint : ESLint + typecheck `tsc --noEmit`.
- OpenAPI 3.1 dans `backend/src/contracts/openapi.yaml`.
- Secrets uniquement via `.env` (non commité) ; `.env.example` fourni.
- Un commit (et un push) par tâche.

## Phase 1 — Socle Express (API-13) `[x]`

- [x] Initialiser `backend/` : package.json, tsconfig strict, ESLint, Vitest, scripts `dev`, `build`, `test`, `lint`, `typecheck`.
- [x] `docker-compose.yml` PostgreSQL (dev + test), `.env.example`, `.gitignore`.
- [x] Config typée validée par Zod au démarrage (échec si variable manquante).
- [x] Chaîne middleware : corrélation (`X-Request-Id`) → logs pino expurgés → Helmet/CORS liste blanche → limite JSON 64 Kio → (emplacements quotas/auth/validation) → routeur `/api/v1` → 404 → gestionnaire d'erreurs central (code stable, message neutre, correlationId, jamais de stack).
- [x] `trust proxy` configuré explicitement via env.
- [x] `GET /api/v1/health` minimal (API-13).
- [x] Tests : health, 404, JSON malformé, corps trop grand, origine CORS refusée, absence de stack trace, en-têtes Helmet.

## Phase 2 — Modèle de données, contrats et catégories (API-14) `[x]`

Correctifs revue Phase 1 :

- [x] `TRUST_PROXY=true` refusé quand `NODE_ENV=production` (false, nombre de sauts ou liste d'adresses/sous-réseaux) + tests.
- [x] `BODY_LIMIT` plafonné à 64 Kio (valeur supérieure refusée au démarrage) + tests.
- [x] Expurgation des logs indépendante de la profondeur (password, passwordHash, token, accessToken, refreshToken, cookie, authorization) + test à 3+ niveaux.

- [x] Schéma Prisma : User, Session, Category, Product, Conversation, ConversationParticipant, Message (contraintes, index, uniques, Decimal prix).
- [x] Migration initiale + seed fictif (catégories, utilisateurs A/B/C/admin).
- [x] Rôle PostgreSQL applicatif à privilèges limités séparé du rôle de migration (script SQL documenté).
- [x] Middleware de validation Zod (params/query/body, `.strict()` refusant les champs inconnus).
- [x] Conventions DTO et catalogue des codes d'erreur.
- [x] Squelette OpenAPI couvrant API-01 à API-14.
- [x] `docs/backend/data-dictionary.md` (classification public/privé/secret).
- [x] `GET /api/v1/categories` (API-14) + tests (catégorie inactive exclue).
- [x] Tests d'intégration : migrations sur base vierge, contraintes d'unicité.

## Phase 3 — Authentification, sessions et profil (API-01 à API-04) `[x]`

Synchronisation équipe :

- [x] `docs/backend/team-sync.md` : Compose/Dockerfile et CI d'Abdelilah, contrats mobile d'Anas, recommandations.
- [x] Corriger `effect` (HIGH Trivy/npm audit) via `overrides` npm.
- [x] OpenAPI messagerie alignée sur le protocole d'Anas (`afterSeq`, `clientMessageId` UUID, normalisation du corps).
- [x] `.env.example` : origine Expo Web de développement dans `CORS_ORIGINS`.
- [x] Vérification typecheck/lint/test/build consignée dans `team-sync.md`.

Correctifs revue Phase 2 :

- [x] Expurgation des logs par fragment de clé (password, token, secret, cookie, authorization, csrf, jwt, apikey ; casse, `-` et `_` ignorés) + tests.
- [x] `TRUST_PROXY` en production : sous-réseaux trop larges (`/0`, préfixe IPv4 < 8, IPv6 < 16) et plus de 3 sauts refusés + tests.
- [x] `Vary: Origin` toujours envoyé (réponse catégories en cache) + tests.
- [x] Seed limité aux bases locales de dev/test (hôte, nom de base, `NODE_ENV`) + test du refus.

- [x] Hachage Argon2id (paramètres justifiés et mesurés).
- [x] `POST /auth/register` : rôle USER forcé, rôle injecté rejeté, doublon concurrent → 409.
- [x] `POST /auth/login` + `/auth/mobile/login` : erreur générique, quota 5 échecs/min compte+IP partagé entre variantes.
- [x] Jeton d'accès JWT 10 min (alg, iss, aud, exp stricts) ; refresh opaque 7 j, empreinte en base, rotation atomique, détection de réutilisation → révocation de la famille.
- [x] Web : cookie `HttpOnly; Secure; SameSite; Path` limité + contrôle Origin + CSRF. Mobile : refresh dans le corps, `Cache-Control: no-store`, aucun cookie accepté.
- [x] `POST /auth/refresh|logout` et variantes mobiles.
- [x] Middleware d'authentification vérifiant la session active en base.
- [x] `GET/PATCH /users/me` (liste blanche de champs).
- [x] Crochet de révocation de session (Socket.IO, phase 5) : événement `revoked` émis à la déconnexion et à la détection de réutilisation.
- [x] OpenAPI API-01..04 (implémentés) et politique de session (`docs/backend/session-policy.md`).
- [x] Tests : mauvais mot de passe, compte désactivé, token altéré/expiré/mauvaise audience, refresh rejoué, renouvellements concurrents, mauvais transport, accès après révocation, absence de hash/token en réponse et en logs.

## Phase 4 — Catalogue et annonces (API-05 à API-08) `[x]`

Synchronisation équipe :

- [x] Changements backend d'Anas (`40f10ef`, Socket.IO) vérifiés : typecheck/lint/test/build, attentes mobile catalogue/produit et session consignées dans `team-sync.md`.

- [x] Module `products` (routes, contrôleur, service, dépôt, schémas Zod stricts) ; DTO public `ProductDto` et DTO propriétaire `OwnProductDto` (+ `status`, `version`) ; prix chaîne canonique à deux décimales sans arrondi.
- [x] `GET /products` : texte, catégorie, prix min/max, tri en liste blanche, pagination curseur (20 par défaut, 100 max).
- [x] `GET /products/:id` : annonce active uniquement, vendeur minimal.
- [x] `GET /users/me/products`, `POST /products` (vendeur issu de la session).
- [x] `PATCH /products/:id` avec version (409 en conflit), `DELETE` = retrait logique.
- [x] Politique 404 pour ressources d'autrui, documentée (`api-conventions.md`), OpenAPI API-05..08 implémentés, exposition des DTO (`data-dictionary.md`).
- [x] Tests : BOLA A/B, propriétaire forgé, champs supplémentaires, bornes de prix, injection SQL, pagination, édition concurrente, double retrait, annonce retirée invisible.

## Phase 5 — Conversations, messages et temps réel (API-09 à API-11) `[x]`

Correctifs revue Phase 4 :

- [x] Test d'intégration du délai de recherche : `statement_timeout` forcé → `503 SERVICE_UNAVAILABLE` (pas 500).
- [x] `data-dictionary.md` : tableau des DTO réparé (paragraphe « Listing exposure » déplacé sous le tableau).

- [x] Service de conversation partagé : création/récupération transactionnelle et unique, vendeur dérivé du produit, acheteur ≠ vendeur (403), annonce publique exigée, deux participants créés atomiquement, course P2002 relue.
- [x] `POST /conversations` (201 créée, 200 existante) et `GET /conversations` (conversations du participant, keyset `updatedAt`/`id`), DTO Conversation d'Anas (`buyer`, `seller`, `lastMessage`).
- [x] Service de message partagé REST/Socket.IO : participant vérifié, normalisation du corps, `seq` alloué par incrément atomique, idempotence `clientMessageId` (même contenu → même message, sinon 409), accusé après commit.
- [x] `GET /conversations/:id/messages` : participant seulement, `seq` croissant, `cursor` ou `afterSeq` (exclusifs), curseur invalide → 400.
- [x] `POST /conversations/:id/messages` : voie REST de secours (201/200), corps strict, enveloppe 8 Kio, quota 30 msg/min/utilisateur partagé + budget par conversation (429 + `Retry-After`).
- [x] Module `realtime` monté (couche d'Anas branchée) : handshake JWT + session, rooms dérivées du serveur, participant au join et à l'envoi, `message:send` via le même service, 8 Kio, quota partagé, déconnexion des sockets à la révocation.
- [x] Contrats : OpenAPI API-09..11 implémentés, `docs/backend/realtime-contract.md`, dictionnaire de données, conventions, `team-sync.md`.
- [x] Tests :
  - [x] conversations : créations concurrentes, acheteur = vendeur, annonce retirée, liste d'un tiers, DTO mobile ;
  - [x] messages : tiers C, expéditeur usurpé, doublons et 409, envois concurrents, séquence sans trou, `afterSeq`/curseur, bornes du corps, 8 Kio, quota REST ;
  - [x] temps réel : jeton altéré/expiré/révoqué, join/envoi d'un tiers, diffusion, quota 429, déconnexion au logout et à la réutilisation ;
  - [x] transverses : `lastMessage` non divulgué, journaux sans corps ni jeton.

## Phase 6 — Intégration de l'assistant IA (API-12) `[x]`

Synchronisation équipe :

- [x] Changements backend d'Anas (`1dad6bc`, `ba2eeb1`, `05d64fb`) vérifiés : typecheck/lint/test/test:realtime/build, garanties phase 5 consignées dans `team-sync.md`.

- [x] Interface fournisseur + implémentation mock (point de branchement pour le module d'Abdelilah).
- [x] `POST /assistant/chat` : session requise, quota utilisateur+IP, validation entrée/sortie, timeout.
- [x] Outil unique autorisé : recherche dans le catalogue public via le service produits ; aucun SQL ni URL arbitraire.
- [x] Prompts non journalisés en entier.
- [x] Contrats : OpenAPI API-12 implémenté, `docs/backend/assistant-integration.md`, conventions, dictionnaire de données, `team-sync.md`.
- [x] Tests :
  - [x] contrat HTTP et quotas : non connecté, corps strict, bornes d'entrée, 429 utilisateur/IP/concurrence, produits publics seulement ;
  - [x] sécurité : injection, outils, références, journaux ;
  - [x] résilience : délai, panne, sortie malformée, base indisponible.

## Phase 7 — Durcissement transversal `[x]`

- Correctifs revue Phase 6
  - [x] R1 Fabrique du fournisseur distant : seuls `NODE_ENV`, `ASSISTANT_MODE`, `ASSISTANT_TIMEOUT_MS` transmis (objet figé).
  - [x] R2 Créneau en cours conservé jusqu'à la fin des appels fournisseur (plafond 30 s) ; historique non fiable documenté.
  - [x] R3 Liens neutralisés côté serveur dans `reply` (`[lien retiré]`).
- [x] Quotas sur inscription, annonces, conversations, messages (429 + `Retry-After`).
- [x] Revue Helmet/CORS/cookies/proxy.
- [x] Inventaire des routes exposées vs OpenAPI et événements Socket.IO (test automatique).
- [x] Tests de résilience : DB indisponible, erreur en cours de transaction (rollback), arrêt propre.
- [x] Test d'expurgation des logs (aucun mot de passe, token, cookie, corps de message).
- [x] Matrice sécurité visiteur/A/B/C/admin sur toutes les routes à identifiant.
- [x] Rôle PostgreSQL applicatif à moindre privilège branché et testé ; URL de migration séparée.
- [x] Exécuter `npm audit`, Semgrep, Gitleaks localement ; corriger, ajouter tests, consigner dans un registre.

## Phase 8 — Documentation et preuves de clôture `[x]`

- Correctifs revue Phase 7
  - [x] R1 (P7-05) Variantes de liens à barres obliques/inverses (`///hôte`, `/\hôte`, `\\hôte`, `http:/hôte`, `http:\\hôte`) neutralisées dans `reply` + tests.

- [x] OpenAPI finalisé avec exemples anonymisés.
- [x] `docs/backend/` : politique de session, matrice rôles/permissions/tests, STRIDE, correspondances OWASP API 2023 / Web 2025.
  - [x] STRIDE (`docs/backend/stride.md`) : flux et frontières de confiance, actifs, propriétaire, mitigation, test, risque résiduel, impact/vraisemblance.
  - [x] Correspondances OWASP API 2023 / Web 2025 (`docs/backend/owasp-mapping.md`) : mesure, code, tests, preuve et limite par risque ; Mobile et LLM renvoyés à Anas et Abdelilah.
- [x] Guide d'exploitation (`docs/backend/operations-guide.md`) : démarrage, migrations, erreurs, corrélation, limites, données de démo.
- [x] Matrice d'acceptation (`docs/backend/acceptance-matrix.md`) : sections 13 et 15, preuve par critère, écarts et état réel de la CI.
- [x] Script de démonstration de soutenance (succès et refus) : docs/backend/demo-script.md et backend/scripts/demo.ts, sorties capturées sur une exécution locale réelle.
- [x] D7 : section Tier 1 Prates & Pereira laissée en attente de la source exacte (non reconstruite). Livré comme placeholder (`docs/backend/tier1-prates-pereira.md`) ; le contenu Tier 1 reste en attente.

- [x] Index de la documentation backend (`docs/backend/README.md`) et pointeur dans `backend/README.md`.
## Hors périmètre / dépendances externes

- Handlers de protocole messagerie détaillés : Anas (le socle serveur est fourni en phase 5).
- Module IA réel : Abdelilah (mock en phase 6).
- Pipeline CI et DAST ZAP : Abdelilah (Mohamed fournit scripts, comptes fictifs et corrections).
