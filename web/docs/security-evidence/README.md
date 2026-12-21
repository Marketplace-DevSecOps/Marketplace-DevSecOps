# Index des preuves de sécurité Web

Toutes les preuves se rapportent au frontend `web/`. Les captures d’interface SEC_001–SEC_005 sont issues de tests Playwright locaux. Les rendus SEC_006–SEC_026 présentent un résultat de test ou d’audit enregistré; ils sont visuellement lisibles mais le rapport JSON source reste l’artefact de référence. Les tests avec mock/fixture portent le statut **SIMULÉ**. Les validations **VALIDÉ RÉELLEMENT** concernent le serveur statique de test local ou l’audit npm à son instant d’exécution, pas le Backend métier en production.

## Captures

| ID | Contrôle | Statut | Test ou source | Capture |
|---|---|---|---|---|
| SEC_001 | Contenu de l’assistant rendu sans HTML actif | SIMULÉ | Playwright, `group-4-security.spec.ts` | [PNG](screenshots/SEC_001_XSS_ASSISTANT.png) |
| SEC_002 | Redirection route privée sans session | SIMULÉ | Playwright, `group-4-security.spec.ts` | [PNG](screenshots/SEC_002_UNAUTHENTICATED_PRIVATE_ROUTE.png) |
| SEC_003 | Validation du formulaire d’authentification | SIMULÉ | Playwright, `group-4-security.spec.ts` | [PNG](screenshots/SEC_003_AUTH_INPUT_VALIDATION.png) |
| SEC_004 | Paramètre catalogue affiché comme texte | SIMULÉ | Playwright, `group-4-additional-evidence.spec.ts` | [PNG](screenshots/SEC_004_UNTRUSTED_CATALOGUE_QUERY.png) |
| SEC_005 | Erreur API neutre face à 500 fixture | SIMULÉ | Playwright, `group-4-api-error-evidence.spec.ts` | [PNG](screenshots/SEC_005_API_ERROR_NEUTRALIZATION_SIMULATED.png) |
| SEC_006 | Jeton en mémoire | SIMULÉ | `src/services/api.test.ts` | [PNG](screenshots/SEC_006_SESSION_TOKEN_MEMORY.png) |
| SEC_007 | Garde CSRF client | SIMULÉ | `src/services/api.test.ts` | [PNG](screenshots/SEC_007_CSRF_CLIENT_GUARD.png) |
| SEC_008 | Refresh concurrent et reprise | SIMULÉ | `src/services/api.test.ts` | [PNG](screenshots/SEC_008_REFRESH_RACE_AND_RETRY.png) |
| SEC_009 | Refresh ancien rejeté | SIMULÉ | `src/services/api.test.ts` | [PNG](screenshots/SEC_009_STALE_SESSION_REJECTED.png) |
| SEC_010 | Pas de replay automatique de mutation | SIMULÉ | `src/services/api.test.ts` | [PNG](screenshots/SEC_010_NO_REPLAY_MUTATION.png) |
| SEC_011 | Redirection d’authentification interne sûre | SIMULÉ | `src/app/App.test.tsx` | [PNG](screenshots/SEC_011_SAFE_REDIRECTS.png) |
| SEC_012 | Validation entrées et DTO | SIMULÉ | `src/domain.test.ts` | [PNG](screenshots/SEC_012_INPUT_AND_DTO_VALIDATION.png) |
| SEC_013 | Allowlist d’URL d’image | SIMULÉ | `src/services/media.test.ts` | [PNG](screenshots/SEC_013_PRODUCT_IMAGE_URL_ALLOWLIST.png) |
| SEC_014 | Type/taille d’image | SIMULÉ | `src/services/media.test.ts` | [PNG](screenshots/SEC_014_UPLOAD_FILE_VALIDATION.png) |
| SEC_015 | Séquence d’upload signée | SIMULÉ | `src/services/media.test.ts` | [PNG](screenshots/SEC_015_SIGNED_UPLOAD_FLOW.png) |
| SEC_016 | ACK Socket.IO conforme au schéma | SIMULÉ | `src/services/realtime.test.ts` | [PNG](screenshots/SEC_016_REALTIME_ACK_VALIDATION.png) |
| SEC_017 | Intégrité et continuité historique | SIMULÉ | `src/services/messageHistory.test.ts` | [PNG](screenshots/SEC_017_MESSAGE_SEQUENCE_INTEGRITY.png) |
| SEC_018 | Headers HTTP du serveur statique local | VALIDÉ RÉELLEMENT | `server.test.mjs` (HTTP local isolé) | [PNG](screenshots/SEC_018_LOCAL_HTTP_SECURITY_HEADERS.png) |
| SEC_019 | Méthodes et chemins statiques | VALIDÉ RÉELLEMENT | `server.test.mjs` (HTTP local isolé) | [PNG](screenshots/SEC_019_STATIC_METHOD_AND_PATH_GUARDS.png) |
| SEC_020 | Origine CSP upload validée | VALIDÉ RÉELLEMENT | `server.test.mjs` (HTTP local isolé) | [PNG](screenshots/SEC_020_CSP_ORIGIN_VALIDATION.png) |
| SEC_021 | Audit npm sans advisory connue | VALIDÉ RÉELLEMENT | `reports/npm-audit.json` | [PNG](screenshots/SEC_021_NPM_AUDIT.png) |
| SEC_022 | Origine API distante exige HTTPS | SIMULÉ | `config.test.ts` | [PNG](screenshots/SEC_022_API_ORIGIN_POLICY.png) |
| SEC_023 | Erreur de quota Socket.IO normalisée | SIMULÉ | `src/services/realtime.test.ts` | [PNG](screenshots/SEC_023_RATE_LIMIT_ACK_VALIDATION.png) |
| SEC_024 | Conversation privée/listeners retirés après déconnexion | SIMULÉ | `src/app/LiveMessages.test.tsx` | [PNG](screenshots/SEC_024_SESSION_DISCONNECT_CLEANUP.png) |
| SEC_025 | Aucun appel IA sans session | SIMULÉ | `src/app/App.test.tsx` | [PNG](screenshots/SEC_025_AI_NO_CALL_WITHOUT_SESSION.png) |
| SEC_026 | Annonce invalide refusée avant sauvegarde | SIMULÉ | `src/app/App.test.tsx` | [PNG](screenshots/SEC_026_INVALID_LISTING_NOT_SAVED.png) |

## Sources machine

- [Résultats Vitest](reports/vitest-results.json) — 93 tests, 19 suites sur 9 fichiers, tous passés dans l’exécution enregistrée.
- [Résultat npm audit](reports/npm-audit.json) — zéro vulnérabilité connue lors de l’exécution.
- [Script de rendu des preuves](../../scripts/capture-security-evidence.mjs) — valide les assertions référencées, refuse l’écrasement des PNG et lance Edge localement.
- [Matrice complète, risques et propriétaires](../WEB_SECURITY_EVIDENCE.md).

Les 26 captures n’établissent pas les contrôles Backend, les propriétés de cookies, les autorisations par objet, les quotas, la sécurité de l’IA ou les en-têtes de staging/production. Voir la matrice pour les actions et propriétaires.
