# Matrice d'acceptation (backend)

Document des sections 13 et 15 du cahier des charges
([Khanfaf_ELKHANFAF.md](../responsibilities/Khanfaf_ELKHANFAF.md)). Il donne, pour chaque critère, un statut, la preuve
(tests, documents, preuves archivées, commits) et les écarts restants.

Règles de lecture :
- **Atteint** : le comportement est démontré par un test qui s'exécute, ou par un fichier de preuve du dépôt.
- **Partiel** : une partie du critère est démontrée ; l'écart est nommé dans la colonne « Écarts ».
- **Non atteint** : rien dans le dépôt ne le démontre.
- Les chemins de tests sont relatifs à `backend/`. Les noms de tests sont ceux des `it(...)` du dépôt (en anglais).
- Les tests tournent sur un serveur de test (HTTP et Socket.IO réels, PostgreSQL de test). Ils ne prouvent pas la
  configuration d'un déploiement (voir [stride.md](stride.md), RES-02).
- Les dernières exécutions locales de la suite complète sont celles de la phase 7 (`9c1198f` : 78 fichiers, 1181 réussis
  et 1 ignoré). Elles n'ont pas été relancées pour ce document, qui ne modifie aucun code.

## 1. État de la CI relevé

Relevé le 2026-12-06 avec `gh run list --branch develop` (lecture seule, `gh` authentifié).

| Exécution (workflow Continuous Integration) | Révision | État |
|---|---|---|
| 47589857526 | `919b824` (D8, tête de `develop` au second relevé du 2026-12-06) | réussie (`success`) |
| 47589066593 | `8ee416b` (D4) | relevé initial : en cours (`in_progress`) |
| 47588905868 | `19f07d1` | annulée (remplacée par le push suivant) |
| 47588746270 | `51bf0d5` | annulée (remplacée par le push suivant) |
| 47588519511 | `cde1228` | annulée (remplacée par le push suivant) |
| 47546580762 | `ab13711` | réussie (`success`), dernière exécution terminée de la CI |

Les exécutions « Continuous Delivery » liées aux trois pushs récents sont `skipped`.

Conséquence : la CI est terminée et verte sur `919b824`, dernier commit de la phase 8 (second relevé, `gh run list`, lecture seule).
Ce relevé est daté : à refaire avant la soutenance si `develop` a avancé.
Dans les exécutions de la phase 7, deux contrôles de synchronisation des documents (`route-inventory`, `security-matrix-doc`)
sont ignorés dans le conteneur CI faute d'arbre `docs/` (voir [owasp-mapping.md](owasp-mapping.md), API9).

## 2. Critères d'acceptation de la section 13

| Domaine | Statut | Preuve | Écarts |
|---|---|---|---|
| Contrat | **Partiel** | `src/contracts/openapi.yaml` 1.0.0 (commit `cde1228`). `tests/unit/openapi.test.ts` : « gives every operation a status, explicit security and error responses ». `tests/unit/openapi-examples.test.ts` : exemples validés par Ajv, « declares a security requirement on every operation ». `tests/security/route-inventory.test.ts` : « every mounted route is documented and every documented operation is mounted ». Les variantes `/auth/mobile/*` sont montées dans `src/modules/auth/auth.routes.ts` et testées dans `tests/integration/auth-login.test.ts`, `tests/integration/auth-refresh-logout.test.ts`. Un fichier de tests existe par groupe d'endpoints API-01 à API-14 (`tests/integration/`, `tests/security/`, `tests/assistant/`). | Aucun test unique ne déclenche chaque statut listé dans le contrat pour chaque opération : le contrat est vérifié sur sa structure et sur la correspondance routes/documentation. API-12 n'est exercé qu'avec le fournisseur `mock`. |
| Données | **Atteint** | `tests/integration/migrations.test.ts` : « applies every migration with prisma migrate deploy » depuis « a database with no tables ». `tests/integration/db-constraints.test.ts` : unicité du courriel, de `(productId, buyerId, sellerId)`, de `(senderId, clientMessageId)`, de `(conversationId, seq)`, bornes de prix, clés étrangères `ON DELETE RESTRICT`. Concurrence : `tests/integration/auth-register.test.ts` (« lets exactly one of two concurrent registrations of the same email succeed »), `tests/integration/conversations.test.ts` (« turns 20 concurrent POSTs into one conversation with exactly two participant rows »), `tests/integration/messages-send.test.ts` (« gives 20 concurrent distinct sends ... the seqs 1..20 without gap »). Garde de base de test : `tests/unit/test-db-guard.test.ts`. | Une seule migration (`20261124171536_init`) : le chemin d'évolution entre deux versions du schéma n'est pas exercé. |
| Session | **Atteint** | Aucun secret en clair : `tests/security/auth-secrets.test.ts` (« stores no plaintext password or token, and every stored hash matches a token the client received »), `tests/integration/sessions.test.ts` (« createSession stores only the SHA-256 hash »). Jetons altérés, expirés, révoqués : `tests/security/auth-tokens.test.ts`, `tests/unit/tokens.test.ts`, `tests/integration/auth-refresh-logout.test.ts`. Rotation : « concurrent duplicate refresh: exactly one wins, the other gets 409 and the family survives », « reuse after the grace window revokes the whole family ». Déconnexion sur socket : `tests/security/realtime-auth.test.ts` (« disconnects a joined socket on mobile logout; the token is then refused everywhere », « disconnects the socket when a refresh token reuse revokes the family »). Politique : [session-policy.md](session-policy.md). | RES-01 reste ouvert : pas de rotation planifiée du secret JWT (voir [stride.md](stride.md)). Un doublon de refresh dans la fenêtre de grâce répond `409` sans révoquer la famille (compromis documenté). |
| Autorisation | **Atteint** | Matrice visiteur/A/B/C/admin générée depuis `tests/security/matrix/table.ts` et vérifiée par `tests/security/security-matrix.test.ts` ; document [security-matrix.md](security-matrix.md) comparé par `tests/security/security-matrix-doc.test.ts`. BOLA : `tests/security/products-bola.test.ts`, `tests/security/conversations-bola.test.ts`, `tests/security/messages-bola.test.ts`, `tests/security/conversations-exposure.test.ts`. Socket.IO : `tests/security/realtime-auth.test.ts` (« answers a third party join and send with NOT_FOUND, identical to an unknown id, and stores nothing »). | Le test de synchronisation du document est ignoré dans le conteneur CI (pas de `docs/`) ; il s'exécute sur un clone complet. |
| Validation | **Atteint** | `tests/security/products-injection.test.ts` : corpus SQL rejoué sur `q`, `sort`, `categoryId`, prix, curseur (« never answers 500 to the corpus on any product route parameter »). Champs inconnus : `tests/security/write-routes-bodies.test.ts`, `tests/unit/validate.test.ts`, `tests/integration/auth-register.test.ts`. Limites : `tests/integration/messages-send.test.ts` (2000 points de code acceptés, 2001 refusés ; 413 au-delà de 8 Kio et de 64 Kio), `tests/unit/pagination.test.ts`. | Le corpus SQL est celui du dépôt, pas un corpus externe. Semgrep ignore `tests/` ([security-register.md](security-register.md)). |
| Messages | **Atteint** | `tests/integration/messages-send.test.ts` : « replays an identical send (200) with the same id, seq and createdAt, without a second row », « refuses the same key with another body (409) ... », « turns 20 concurrent identical sends into one row ». Accusé après transaction : `tests/integration/transaction-rollback.test.ts` (« REST: a failing insert leaves the counter and the messages unchanged », « Socket.IO: a failing insert acks ok:false, broadcasts nothing and leaves no gap »). Interopérabilité : `tests/integration/messaging-interop.test.ts`, `tests/realtime/interop-client.test.ts`, `tests/realtime/messaging.socket.test.ts`. | Aucun écart propre au critère. Le serveur est une instance unique (voir Quotas). |
| Erreurs et logs | **Partiel** | Réponses : `tests/security/error-leak.test.ts`, `tests/security/validation-leak.test.ts`, `tests/unit/error-catalogue.test.ts`. Journaux : `tests/security/log-hygiene.test.ts`, `tests/security/log-redaction.test.ts`, `tests/security/messaging-logs.test.ts`, `tests/security/correlation-id.test.ts`. Panne DB : `tests/integration/db-unavailable.test.ts` (503 neutre en moins de 7 s). Aucune écriture partielle : `tests/integration/transaction-rollback.test.ts`. Panne assistant : `tests/assistant/integration/chat-resilience.test.ts` (« answers 503 with no partial reply for a malformed output »). | La panne « IA » est testée avec un fournisseur `mock` qui simule les pannes ; **aucun fournisseur réel n'est validé** (RES-04). Pas d'alerte sur abus répétés (RISK-01) ; les refus Socket.IO ne sont pas journalisés (RISK-02). Rétention et accès aux journaux non prouvés dans le dépôt. |
| Quotas | **Partiel** | `tests/security/quotas.test.ts` (« allows N registrations, then 429 without creating the account », en-tête `RateLimit-Policy`, « a rotating X-Forwarded-For does not reset the quota (TRUST_PROXY=false) »), `tests/integration/client-flows-quotas.test.ts`, `tests/unit/message-quota.test.ts`, `tests/security/trust-proxy.test.ts`, `tests/assistant/integration/chat-contract.test.ts` (« refuses a second concurrent turn of the same user with Retry-After: 1 »). Politique : [api-conventions.md](api-conventions.md). | Seuils **provisoires, non mesurés** (RISK-03). Compteurs en mémoire : valables pour une seule instance. Pas de limite de connexions Socket.IO par IP (RES-03). Les tests de charge réels ne sont pas faits. |
| DevSecOps | **Partiel** | Tests obligatoires : suite locale de la phase 7 (voir plus haut) ; CI : voir la section 1. Analyses : `docs/backend/evidence/npm-audit-after.json`, `semgrep-after.json`, `gitleaks-after.json` ; registre [security-register.md](security-register.md) ; `tests/security/dependency-advisories.test.ts`. Analyses locales ponctuelles, datées dans le registre. | Aucune exécution de la CI n'est terminée sur la tête de `develop` au relevé (section 1). Pas de rapport ZAP joint (workflow d'Abdelilah). Gitleaks garde 9 faux positifs triés dans l'historique. Le contrôle continu des dépendances relève d'Abdelilah (RISK-01). **Les 11 pratiques Tier 1 de Prates et Pereira ne sont pas traitées : la source exacte manque** (voir D7). |

## 3. Checklist de la section 15

| # | Élément | Statut | Preuve ou écart |
|---|---|---|---|
| 1 | Valider le modèle User/Session/Product/Conversation/Message et les DTO | Atteint | [data-dictionary.md](data-dictionary.md), `prisma/schema.prisma`, `tests/unit/dto.test.ts`, `tests/integration/db-constraints.test.ts`. |
| 2 | Fixer prix, devise, tailles et pagination | Atteint | `tests/integration/db-constraints.test.ts` (bornes de prix, devise), `tests/unit/pagination.test.ts`, [api-conventions.md](api-conventions.md). |
| 3 | Documenter endpoints et statuts dans le contrat | Atteint | `src/contracts/openapi.yaml`, `tests/unit/openapi.test.ts`, `tests/security/route-inventory.test.ts`. Limite : voir Contrat. |
| 4 | Séparer contrôleurs, services et accès Prisma | Atteint | Structure `src/modules/<module>/` (routes, contrôleur, service, dépôt). Constat de structure, sans test dédié. |
| 5 | Migrations et jeux PostgreSQL fictifs isolés | Atteint | `tests/integration/migrations.test.ts`, `tests/unit/test-db-guard.test.ts`, `tests/unit/seed-guard.test.ts`, [operations-guide.md](operations-guide.md). |
| 6 | Sélectionner et paramétrer le hachage | Atteint | Argon2id : `tests/unit/password.test.ts`. |
| 7 | Session courte, rotation atomique, révocation | Atteint | `tests/integration/sessions.test.ts`, `tests/unit/tokens.test.ts`. |
| 8 | Cookies, CSRF Web, transport mobile explicite | Atteint | `tests/security/cookies.test.ts`, `tests/security/csrf-origin.test.ts`, `tests/unit/csrf.test.ts`, routes `/auth/mobile/*`. |
| 9 | Renouvellements concurrents et réutilisation | Atteint | `tests/integration/sessions.test.ts` (doublon concurrent, réutilisation hors fenêtre). |
| 10 | Profil et rôle protégés de l'affectation massive | Atteint | `tests/integration/users-me.test.ts`, `tests/integration/auth-register.test.ts`, `tests/security/write-routes-bodies.test.ts`. |
| 11 | Catalogue public paginé et détail filtré | Atteint | `tests/integration/products-search.test.ts`, `tests/integration/products-detail.test.ts`, `tests/security/products-exposure.test.ts`. |
| 12 | Créations et mutations avec propriété et version | Atteint | `tests/security/products-bola.test.ts` (« answers 409 CONFLICT to a stale or future version and changes nothing », « lets exactly one of several concurrent PATCHes at the same version succeed »), `tests/integration/products-create.test.ts`. |
| 13 | BOLA/IDOR sur chaque route à identifiant | Atteint | `tests/security/security-matrix.test.ts` et les trois fichiers BOLA. |
| 14 | Conversations uniques, participants contrôlés | Atteint | `tests/integration/conversations.test.ts`, `tests/integration/db-constraints.test.ts`. |
| 15 | Service de message partagé REST/Socket.IO | Atteint | `tests/integration/realtime.test.ts` (« allocates contiguous seqs to concurrent socket and REST sends of both participants »). |
| 16 | Séquence, idempotence, accusé après persistance | Atteint | `tests/integration/messages-send.test.ts`, `tests/integration/transaction-rollback.test.ts`. |
| 17 | Refuser rooms et messages d'un tiers (avec Anas) | Atteint | `tests/security/realtime-auth.test.ts`, `tests/security/messaging-campaign.test.ts`. |
| 18 | Intégrer l'IA sans accès SQL ni outil arbitraire | Partiel | `tests/assistant/security/chat-security.test.ts`, `tests/assistant/unit/orchestrator.test.ts` (un seul outil de lecture). Fournisseur `mock` uniquement. |
| 19 | Limites, CORS, Helmet, proxy de confiance | Atteint | `tests/security/headers.test.ts`, `tests/security/cors.test.ts`, `tests/security/trust-proxy.test.ts`, `tests/security/startup-config.test.ts`. TLS hors périmètre du dépôt (RES-02). |
| 20 | Journaux expurgés, corrélation et alertes | Partiel | Journaux et corrélation testés (voir Erreurs et logs). Alertes sur abus répétés : ouvertes (RISK-01). |
| 21 | Pannes DB/IA, rollback, erreurs malformées | Partiel | DB et rollback testés. Panne IA testée sur `mock` seulement. |
| 22 | Données de test et contrats pour le DAST | Partiel | Comptes de démonstration fictifs dans `prisma/seed.ts` et contrat OpenAPI fournis. Le workflow ZAP appartient à Abdelilah ; aucun rapport joint. |
| 23 | Corriger les analyses et conserver la revalidation | Partiel | Fichiers `*-before.json` et `*-after.json` pour npm audit, Semgrep et Gitleaks dans `docs/backend/evidence/`. Pas de revalidation ZAP. |
| 24 | Traçabilité Tier 1 après réception de la source exacte | Non atteint | Source exacte non reçue ; la liste n'est volontairement pas reconstruite (voir D7). |
| 25 | Matrice d'acceptation et démonstrations | Atteint | Ce document (D5) et le script de démonstration [demo-script.md](demo-script.md) avec `backend/scripts/demo.ts` (D6), sorties réelles capturées dans le document. |

## 4. Écarts connus à ne pas masquer

- **Test POSIX ignoré sous Windows** : `tests/integration/shutdown.test.ts`, « real SIGTERM to src/server.ts: same guarantees, exit code 0 », est exécuté seulement si `process.platform !== 'win32'`. Il est ignoré sur le poste Windows de développement. D'après le relevé de la phase 7, il passe dans la CI Linux ; ce document ne l'a pas revérifié.
- **Assistant en mode `mock` uniquement** : `ASSISTANT_MODE=provider` est refusé au démarrage tant qu'aucun adaptateur n'est enregistré (`tests/assistant/integration/chat-route.test.ts`). Aucun fournisseur réel n'est validé ; aucun succès en `mock` ne doit être présenté comme validation du fournisseur réel (section 16 de la spécification).
- **Pratiques Tier 1 en attente** : sans la source exacte, aucune correspondance n'est produite (voir D7).
- **CI non terminée sur la tête de `develop`** au moment du relevé (section 1).
- **Tests de synchronisation de documents** ignorés dans le conteneur CI (deux tests).
- **Seuils de quotas, rotation du secret JWT, TLS, alertes** : ouverts, voir [stride.md](stride.md) section 5.

## 5. Totaux

| Statut | Critères section 13 (9) | Checklist section 15 (25) | Total (34) |
|---|---|---|---|
| Atteint | 5 | 19 | 24 |
| Partiel | 4 | 5 | 9 |
| Non atteint | 0 | 1 | 1 |
