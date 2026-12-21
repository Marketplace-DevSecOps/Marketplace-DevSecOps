# Phase 2 — Registre des preuves

Cette liste distingue une exécution réelle d'une lecture de code. `PASS` ne vaut que pour le périmètre précisé. `BLOCKED` signifie que le scénario n'a pas été envoyé, faute d'un Backend isolé ou d'un accès autorisé. Aucun nouveau PNG n'a été produit : les preuves UI existantes de Phase 1 sont référencées lorsqu'elles correspondent, afin d'éviter les doublons. Les nouvelles sorties de commandes et Playwright se trouvent dans `reports/`.

| ID | Contrôle / scénario | Résultat réel | Source ou test | Preuve (fichier unique) |
|---|---|---|---|---|
| P2-001 | Token d'accès gardé en mémoire; absence de stockage local testée | PASS client | `src/services/api.test.ts` — token memory | `items/P2-001-token-memory.md` |
| P2-002 | Rejet de token avec espaces/contrôles | PASS client | `src/services/api.test.ts` — token validation | `items/P2-002-token-format.md` |
| P2-003 | Refresh parallèle regroupé | PASS simulé | `src/services/api.test.ts` — parallel 401 renewals | `items/P2-003-refresh-coalescing.md` |
| P2-004 | Réponse refresh tardive après logout/changement de compte | PASS simulé | `src/services/api.test.ts` — stale refresh | `items/P2-004-stale-refresh.md` |
| P2-005 | CSRF absent ou mal formé bloque l'envoi client | PASS client | `src/services/api.test.ts` — CSRF guard | `items/P2-005-csrf-client.md` |
| P2-006 | Expiration réelle de session | BLOCKED | Pas d'horloge de test ni API de test reliée à `marketplace_test` | `items/P2-006-session-expiry.md` |
| P2-007 | Route privée sans session | PASS UI démo | Playwright `group-4-security.spec.ts` | `items/P2-007-private-route.md`; capture Phase 1 `../../screenshots/SEC_034_private_route_redirect.png` |
| P2-008 | Email mal formé rejeté sans mutation | PASS UI démo | Playwright `group-4-security.spec.ts` | `items/P2-008-auth-validation.md`; capture Phase 1 `../../screenshots/SEC_035_auth_form_validation.png` |
| P2-009 | Mauvais identifiants et message non énumérant | PASS antérieur, non réexécuté ici | Rapport Phase 1, réel sur `marketplace_dev` | `items/P2-009-invalid-login.md` |
| P2-010 | Réinitialisation de mot de passe | NOT IMPLEMENTED | Aucun parcours/endpoint identifié dans l'audit antérieur | `items/P2-010-password-reset.md` |
| P2-011 | BOLA produit, propriétaire contre autre compte | BLOCKED | Besoin de données jetables et Backend de test isolé | `items/P2-011-product-bola.md` |
| P2-012 | BOLA conversation/messages | BLOCKED | Pas de compte/session de test relié à la base isolée | `items/P2-012-message-bola.md` |
| P2-013 | RBAC endpoint réservé | BLOCKED | Pas d'endpoint/compte autorisé vérifié pendant cette exécution | `items/P2-013-rbac.md` |
| P2-014 | XSS stocké dans titre/description produit | BLOCKED | Aucun produit de test créé; API active pointe vers la base dev | `items/P2-014-stored-product-xss.md` |
| P2-015 | XSS stocké dans le profil | BLOCKED | Aucun profil de test modifié | `items/P2-015-profile-xss.md` |
| P2-016 | XSS dans la recherche | PASS limité, preuve antérieure | Entrée de recherche inerte; ne couvre pas les réponses API arbitraires | `items/P2-016-search-xss.md`; capture `../../screenshots/end-to-end/E2E_022_xss_search_payload_inert.png` |
| P2-017 | Payload HTML/handlers dans l'assistant | PASS UI démo | Playwright `untrusted assistant text stays inert`; aucun appel IA | `items/P2-017-assistant-dom-xss.md` |
| P2-018 | XSS dans contenu produit fourni par l'API | BLOCKED | Aucun contenu hostile stocké dans DB de test | `items/P2-018-api-content-xss.md` |
| P2-019 | Erreur assistant contenant HTML/stack | PASS simulé | `src/app/App.test.tsx` — unexpected server errors | `items/P2-019-assistant-error-rendering.md` |
| P2-020 | Redirection login vers origine externe | PASS simulé | `src/app/App.test.tsx` — rejects external login return destination | `items/P2-020-open-redirect.md` |
| P2-021 | Traversée de chemin du serveur statique | PASS test HTTP local | `server.test.mjs` — malformed/escaping paths | `items/P2-021-static-path-traversal.md` |
| P2-022 | Origine API distante en HTTP refusée en build | PASS simulé | `src/services/api.test.ts` — compiled build URL policy | `items/P2-022-api-origin-policy.md` |
| P2-023 | Validation stricte des DTO | PASS client | `src/domain.test.ts` et schémas Zod | `items/P2-023-dto-validation.md` |
| P2-024 | Mass assignment seller/status/currency côté API | BLOCKED cette Phase | Backend ne doit pas être sondé sur la base dev | `items/P2-024-mass-assignment.md` |
| P2-025 | Limites/cursors de pagination client | PASS client | `src/services/api.ts` et tests API/DTO | `items/P2-025-pagination-bounds.md` |
| P2-026 | Rate limit login côté serveur | PASS antérieur, non réexécuté | Rapport Phase 1 sur l'API locale de développement | `items/P2-026-login-rate-limit.md` |
| P2-027 | Probes SQL injection sur endpoints isolés | BLOCKED | La seule API active vise `marketplace_dev` | `items/P2-027-sql-injection.md` |
| P2-028 | Type/taille d'image contrôlés avant upload | PASS client | `src/services/media.test.ts`, `validateImageFile` | `items/P2-028-upload-client-validation.md` |
| P2-029 | MIME réel, autorisation et accès aux objets uploadés | BLOCKED | Aucun upload réel; dépend du Backend/stockage | `items/P2-029-upload-server.md` |
| P2-030 | Validation des ACK Socket.IO | PASS simulé | `src/services/realtime.test.ts` | `items/P2-030-socket-ack.md` |
| P2-031 | Origin/auth/room cross-user WebSocket | BLOCKED | Pas de protocole live de test relié à DB isolée | `items/P2-031-websocket-auth.md` |
| P2-032 | Séquence/idempotence de message côté client | PASS simulé | `src/services/messageHistory.test.ts`, tests realtime | `items/P2-032-message-sequence.md` |
| P2-033 | Cache d'une page privée après logout | BLOCKED côté serveur | La page statique est publique; cache API privé à confirmer sur staging | `items/P2-033-private-cache.md` |
| P2-034 | CSP, anti-frame, nosniff et headers serveur Web | PASS test HTTP local | `server.test.mjs` inclus dans Vitest | `items/P2-034-static-security-headers.md` |
| P2-035 | Source maps dans build local | PASS local | Inspection `web/dist`: 0 `.map` | `items/P2-035-source-maps.md` |
| P2-036 | Advisories dépendances npm | PASS instantané | `npm.cmd audit --audit-level=moderate --json`: 0 | `items/P2-036-npm-audit.md` |
| P2-037 | Analyse SAST dédiée | BLOCKED outil absent | Outils Semgrep/Trivy indisponibles localement | `items/P2-037-sast.md` |
| P2-038 | Motifs courants de secrets dans texte Web | PASS limité | Recherche manuelle, `.env*` exclus | `items/P2-038-secret-pattern-scan.md` |
| P2-039 | Permissions minimales et pinning CI | PARTIAL, lecture seule | Workflows inspectés; permissions globales généralement read, certaines actions par tag | `items/P2-039-ci-permissions.md` |
| P2-040 | HTTPS/HSTS origine déployée | BLOCKED | Aucun staging HTTPS fourni; localhost HTTP n'établit pas HSTS | `items/P2-040-https-hsts.md` |

## Sorties exécutées

- `reports/vitest-output.txt` : suite Web, 104/104.
- `reports/vitest-verbose-output.txt` : noms de tests et résultats détaillés, 104/104.
- `reports/build-output.txt` : TypeScript et build production.
- `reports/playwright-mode-true.txt` : 3/3 en mode démo, Edge.
- `reports/playwright-mode-false.txt` : 1/1 en mode API; réponse 500 interceptée, sans Backend.
- `reports/npm-audit.json` : audit du lockfile, 0 advisories connues.
- `reports/eslint-output.txt` : lint bloqué, dépendances locales absentes.
