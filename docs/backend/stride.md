# Modèle de menaces STRIDE (backend)

Document de la section 8 du cahier des charges
([Khanfaf_ELKHANFAF.md](../responsibilities/Khanfaf_ELKHANFAF.md)) : schéma de flux, classification des actifs,
évaluation impact/vraisemblance, puis une menace par ligne avec propriétaire, mitigation, test et risque résiduel.
Il s'appuie sur les documents existants : [security-matrix.md](security-matrix.md),
[session-policy.md](session-policy.md), [db-roles.md](db-roles.md), [api-conventions.md](api-conventions.md),
[realtime-contract.md](realtime-contract.md), [assistant-integration.md](assistant-integration.md) et
[security-register.md](security-register.md).

Périmètre : l'API Express, ses accès PostgreSQL, le serveur Socket.IO et le module assistant (fournisseur `mock`).
Les clients web et mobile (Hanane, Anas) et le pipeline CI/DAST (Abdelilah) sont hors périmètre ; ils apparaissent
seulement comme acteurs ou comme dépendances.

Les chemins de tests sont relatifs à `backend/`. Chaque test cité existe dans le dépôt. Les risques marqués
« ouvert » ne sont pas couverts par un test ou par une mesure du dépôt et sont assumés comme tels.

## 1. Schéma de flux et frontières de confiance

```mermaid
flowchart LR
    subgraph ZC["Zone non fiable : clients"]
        W["Client web (navigateur)"]
        M["Client mobile"]
        V["Visiteur / attaquant"]
    end

    subgraph ZA["Zone API (processus Node, à confiance partielle)"]
        MW["Middlewares : CORS, Helmet, JSON seul,<br/>corrélation, quotas, requireAuth, Zod"]
        REST["Routes REST /api/v1<br/>auth, users, categories, products,<br/>conversations, messages"]
        SIO["Socket.IO /socket.io<br/>handshake JWT, rooms conversation:*"]
        SVC["Services métier + messaging<br/>(autorisation propriétaire / participant)"]
        AST["Module assistant<br/>orchestrateur + catalogue d'outils"]
    end

    subgraph ZD["Zone données (confiance forte)"]
        PG[("PostgreSQL<br/>rôle marketplace_app")]
    end

    subgraph ZP["Zone fournisseur IA (non fiable)"]
        PR["Fournisseur assistant<br/>mock aujourd'hui, adaptateur distant à venir"]
    end

    LOG[["Journaux JSON (stdout)"]]

    W -- "F1 HTTPS + JSON, cookie mp_refresh, X-CSRF-Token" --> MW
    M -- "F2 HTTPS + JSON, Bearer" --> MW
    V -- "F3 requêtes anonymes" --> MW
    W -. "F4 WebSocket + auth.accessToken" .-> SIO
    M -. "F4 WebSocket + auth.accessToken" .-> SIO
    MW --> REST
    REST --> SVC
    SIO --> SVC
    SVC -- "F5 Prisma, requêtes paramétrées" --> PG
    REST -- "F6 POST /assistant/chat" --> AST
    AST -- "F7 outil searchProducts (lecture)" --> SVC
    AST -- "F8 prompt + messages, délai borné" --> PR
    PR -- "F9 réponse non fiable, validée" --> AST
    SVC -- "F10 diffusion message:created" --> SIO
    MW --> LOG
    SVC --> LOG
    SIO --> LOG
```

Frontières de confiance (TB) :

| TB | Frontière | Ce qui la franchit | Contrôles à la frontière |
|---|---|---|---|
| TB1 | Clients ↔ Express (F1, F2, F3) | Requêtes HTTP, cookies, jetons, corps JSON | TLS (terminé hors de l'API, voir RES-02), CORS en liste blanche, Helmet, corps JSON seul et limité, quotas, validation Zod stricte, jeton + session relue en base, CSRF sur les routes Web à cookie |
| TB2 | Express ↔ PostgreSQL (F5) | Requêtes Prisma, transactions | Requêtes paramétrées, rôle applicatif à moindre privilège (sans `TRUNCATE`, sans DDL), URL de migration séparée, délai d'instruction, erreurs DB neutralisées |
| TB3 | Clients ↔ Socket.IO ↔ services (F4, F10) | Handshake, `conversation:join`, `message:send`, diffusion | Jeton vérifié au handshake et session relue, identité issue du socket (jamais du corps), autorisation participant avant chaque join/send, enveloppe de 8 Kio, quotas, `NOT_FOUND` identique pour un tiers |
| TB4 | Module assistant ↔ fournisseur (F8, F9) | Prompt et historique vers le fournisseur ; réponse et appels d'outils en retour | Schéma d'entrée strict, un seul outil de lecture, arguments validés, délai unique (`ASSISTANT_TIMEOUT_MS`), sortie validée, liens neutralisés, références produit filtrées, aucune configuration sensible transmise à l'adaptateur |

## 2. Classification des actifs

Échelle : **Secret** (compromission = prise de contrôle), **Confidentiel** (donnée privée d'un utilisateur),
**Interne** (utile à un attaquant, pas privé), **Public** (déjà exposé par conception).

| Actif | Où | Classe | Confidentialité / Intégrité / Disponibilité |
|---|---|---|---|
| Secrets JWT et de CSRF, mot de passe du rôle `marketplace_app`, `DATABASE_URL` | variables d'environnement, jamais dans le dépôt | Secret | C élevée, I élevée, D moyenne |
| Mots de passe (en clair, en transit uniquement) | corps de `/auth/register` et `/auth/login` | Secret | C élevée |
| Hachages Argon2id des mots de passe | table `User` | Secret | C élevée, I élevée |
| Jetons d'accès (JWT 600 s) et de rafraîchissement (hachés SHA-256 en base) | clients, table `Session` | Secret | C élevée, I élevée |
| Courriels et noms d'affichage | table `User` | Confidentiel (donnée personnelle) | C moyenne, I moyenne |
| Corps de messages, métadonnées de conversation | tables `Message`, `Conversation`, `ConversationParticipant` | Confidentiel | C élevée, I élevée |
| Historique de session assistant envoyé par le client | requête `POST /assistant/chat` | Confidentiel (non persisté) | C moyenne |
| Annonces actives (titre, prix, description) | table `Product` | Public ; l'intégrité (propriétaire, prix) reste sensible | C faible, I élevée |
| Clé du fournisseur IA réel | à venir (Abdelilah) | Secret | C élevée |
| Journaux applicatifs (codes, identifiants, corrélation) | stdout | Interne (sans contenu privé par conception) | C moyenne, D moyenne |
| Disponibilité de l'API, de la base et du temps réel | processus et base | Interne | D élevée |

## 3. Échelle d'évaluation

Impact (si la menace se réalise) : **1 faible** (gêne localisée), **2 moyen** (données d'un utilisateur ou service
dégradé), **3 élevé** (données de tiers, prise de compte ou indisponibilité générale).
Vraisemblance (avec les mitigations en place) : **1 faible**, **2 moyenne**, **3 élevée**.
Niveau = impact × vraisemblance : 1-2 faible, 3-4 moyen, 6-9 élevé. Les valeurs sont un jugement de l'auteur, pas
une mesure ; elles servent à classer les menaces et se discutent en soutenance.

Propriétaires : **Mohamed** (API, sessions, base, quotas), **Anas** (`messaging.socket.ts`, clients mobile),
**Abdelilah** (pipeline, exploitation, fournisseur IA réel), **Hanane** (client web).

## 4. Menaces et traitement

Légende de l'impact / vraisemblance : `I`/`V` puis niveau. Statut du risque résiduel : **accepté** (documenté, pas
d'action prévue) ou **ouvert** (action restante nommée).

### Usurpation d'identité (S)

| ID | Scénario | I / V | Propriétaire | Mitigation en place | Test de référence | Risque résiduel |
|---|---|---|---|---|---|---|
| S-01 | Jeton d'accès forgé, altéré, expiré ou `alg: none` | 3 / 1 : faible | Mohamed | JWT HS256 avec `iss`/`aud`/`exp`, algorithme imposé, session relue en base à chaque requête | `tests/security/auth-tokens.test.ts`, `tests/unit/tokens.test.ts` | Accepté : la sécurité repose sur le secret JWT, géré hors dépôt (RES-01 pour la rotation) |
| S-02 | Jeton volé ou session fermée réutilisée | 3 / 2 : élevé | Mohamed | Jeton d'accès de 600 s ; déconnexion, désactivation du compte et réutilisation de refresh révoquent la session immédiatement ; refresh à usage unique, hachée, rotation par famille | `tests/security/auth-tokens.test.ts` (accès après déconnexion/révocation), `tests/integration/sessions.test.ts`, `tests/integration/auth-refresh-logout.test.ts` | Accepté : un jeton volé reste utilisable jusqu'à sa révocation ou 600 s ; un doublon de refresh dans les 10 s donne `409` sans révoquer la famille (compromis documenté dans `session-policy.md`) |
| S-03 | Requête inter-sites (CSRF) sur les routes Web à cookie | 2 / 2 : moyen | Mohamed | Cookie `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`, `Origin` en liste blanche, jeton CSRF à double soumission signé | `tests/security/csrf-origin.test.ts`, `tests/security/cookies.test.ts`, `tests/unit/csrf.test.ts` | Accepté |
| S-04 | Faux expéditeur sur Socket.IO ou REST (`senderId` choisi par le client) | 3 / 1 : faible | Anas (socket), Mohamed (REST) | L'expéditeur vient de la session du socket ou du jeton ; un `senderId` dans la charge utile donne `VALIDATION_ERROR` sans écriture | `tests/security/realtime-auth.test.ts`, `tests/security/messaging-campaign.test.ts` (SEC-MSG-04) | Accepté |
| S-05 | Handshake Socket.IO avec jeton absent, altéré, dans l'URL ou depuis une origine interdite | 3 / 2 : élevé | Anas | Jeton lu uniquement dans `auth.accessToken`, vérifié et session relue au handshake ; origine contrôlée | `tests/security/realtime-auth.test.ts`, `tests/security/messaging-campaign.test.ts` (SEC-MSG-07, 08, 09, 11) | Accepté |
| S-06 | Bourrage d'identifiants et énumération de comptes à la connexion | 2 / 3 : élevé | Mohamed | Argon2id, quotas 5 échecs/min par (courriel, IP) et 20/min par IP, réponse 401/429 identique pour compte connu ou inconnu | `tests/security/auth-abuse.test.ts`, `tests/security/auth-secrets.test.ts`, `tests/unit/password.test.ts` | Accepté pour le compte ; le compteur par IP est partagé derrière une même adresse (voir RISK-03) |
| S-07 | Interception du transport (écoute réseau, jeton ou cookie en clair) | 3 / 2 : élevé | Abdelilah (TLS), Mohamed (cookies) | Cookie `Secure`, `Cache-Control: no-store` sur les réponses à jeton, jeton web gardé en mémoire côté client | `tests/security/cookies.test.ts`, `tests/integration/auth-login.test.ts` (`no-store`) | **Ouvert (RES-02)** : l'API ne termine pas TLS elle-même et aucun test du dépôt ne prouve le chiffrement de bout en bout ; il dépend du proxy de déploiement (Abdelilah) |

### Altération (T)

| ID | Scénario | I / V | Propriétaire | Mitigation en place | Test de référence | Risque résiduel |
|---|---|---|---|---|---|---|
| T-01 | Affectation de masse : `role: ADMIN` à l'inscription, `sellerId`, `status`, `version`, `createdAt` ou `senderId` dans un corps | 3 / 2 : élevé | Mohamed | Schémas Zod stricts (`unrecognized_keys` refusé), rôle et vendeur fixés côté serveur | `tests/integration/auth-register.test.ts` (champ injecté), `tests/integration/products-create.test.ts`, `tests/security/products-bola.test.ts` (transfert d'annonce), `tests/security/messaging-campaign.test.ts` (SEC-MSG-03), `tests/unit/validate.test.ts` | Accepté |
| T-02 | Modification ou suppression de l'annonce ou du message d'un tiers (BOLA/IDOR) | 3 / 2 : élevé | Mohamed | Filtre propriétaire/participant dans chaque requête, `404` identique à un identifiant inconnu, version optimiste sur les annonces | `tests/security/products-bola.test.ts`, `tests/security/conversations-bola.test.ts`, `tests/security/messages-bola.test.ts`, `tests/security/security-matrix.test.ts` | Accepté |
| T-03 | Injection SQL via `q`, `sort`, `categoryId`, prix, curseur | 3 / 1 : faible | Mohamed | Opérations Prisma paramétrées, listes blanches de tri, curseur validé, caractères de contrôle refusés | `tests/security/products-injection.test.ts`, `tests/unit/pagination.test.ts` | Accepté ; analyse Semgrep sans résultat (`security-register.md`) |
| T-04 | Rejeu d'un envoi de message ou envois concurrents créant des doublons ou des trous de séquence | 2 / 2 : moyen | Mohamed | `clientMessageId` idempotent par expéditeur, séquence par conversation en transaction, rejeu identique renvoie le même message | `tests/integration/messages-send.test.ts`, `tests/security/messaging-campaign.test.ts` (SEC-MSG-06) | Accepté |
| T-05 | Altération de la base par une faille applicative (écriture hors périmètre, DDL, `TRUNCATE`) | 3 / 1 : faible | Mohamed | Rôle `marketplace_app` limité au DML, migrations avec un rôle distinct, contraintes relationnelles | `tests/integration/app-role.test.ts`, `tests/integration/db-constraints.test.ts`, `tests/integration/migrations.test.ts` | Accepté ; en local le rôle de migration est un super-utilisateur Docker (voir `db-roles.md`) |
| T-06 | Dépendance vulnérable (chaîne logicielle) | 3 / 2 : élevé | Mohamed | `npm audit` sans résultat haut ou critique, verrous testés pour `engine.io` et `cross-spawn` | `tests/security/dependency-advisories.test.ts` | Ouvert, délégué : le contrôle continu en CI relève d'Abdelilah (RISK-01) |

### Répudiation (R)

| ID | Scénario | I / V | Propriétaire | Mitigation en place | Test de référence | Risque résiduel |
|---|---|---|---|---|---|---|
| R-01 | Un utilisateur conteste avoir publié une annonce ou envoyé un message | 2 / 2 : moyen | Mohamed | Identifiant de message persisté, séquence et `createdAt` fixés par le serveur, expéditeur issu de la session | `tests/integration/messages-send.test.ts`, `tests/integration/messages-history.test.ts` | Accepté : pas de signature cryptographique des messages ; la preuve repose sur la base et ses sauvegardes |
| R-02 | Action sensible sans trace (connexion échouée, refus d'accès, rotation, révocation, quota) | 2 / 2 : moyen | Mohamed | Événements `security.*` et `auth.*` avec identifiant de corrélation, sans contenu privé | `tests/security/log-hygiene.test.ts`, `tests/security/correlation-id.test.ts`, `tests/unit/session-events.test.ts` | Accepté pour REST |
| R-03 | Refus Socket.IO sans ligne de journal (jeton refusé, `join`/`send` refusé, 429 socket) | 2 / 2 : moyen | Anas | Les refus sont appliqués et testés mais ne sont pas journalisés | `tests/security/realtime-auth.test.ts` (refus appliqués, pas de journal) | **Ouvert (RISK-02)** : changement proposé à Anas dans `team-sync.md` |
| R-04 | Abus répété sans alerte | 2 / 2 : moyen | Abdelilah (alerte), Mohamed (événements) | Les événements existent, les quotas répondent 429 | `tests/security/quotas.test.ts` | **Ouvert (RISK-01)** : personne n'est notifié, l'attaque se voit en lisant les journaux |

### Divulgation d'information (I)

| ID | Scénario | I / V | Propriétaire | Mitigation en place | Test de référence | Risque résiduel |
|---|---|---|---|---|---|---|
| I-01 | Lecture de l'historique ou des métadonnées d'une conversation par un tiers ou un admin | 3 / 2 : élevé | Mohamed, Anas (socket) | Contrôle participant ; l'admin n'a aucun droit implicite ; `404` identique à un identifiant inconnu ; tiers jamais présent dans la room | `tests/security/security-matrix.test.ts`, `tests/security/conversations-bola.test.ts`, `tests/security/messages-bola.test.ts`, `tests/security/conversations-exposure.test.ts` | Accepté |
| I-02 | Hachage, jeton, courriel ou rôle présents dans une réponse publique | 3 / 1 : faible | Mohamed | DTO minimaux en liste blanche | `tests/unit/dto.test.ts`, `tests/security/products-exposure.test.ts` | Accepté |
| I-03 | Stack trace, URL de base ou message de pilote dans une erreur | 2 / 1 : faible | Mohamed | Gestionnaire d'erreurs central, corps neutre `{ error: { code, message, correlationId } }`, erreurs DB neutralisées | `tests/security/error-leak.test.ts`, `tests/security/validation-leak.test.ts`, `tests/unit/error-catalogue.test.ts` | Accepté |
| I-04 | Mot de passe, jeton, cookie ou corps de message dans les journaux | 3 / 1 : faible | Mohamed | Expurgation des journaux, aucun corps ni prompt journalisé | `tests/security/log-redaction.test.ts`, `tests/security/log-hygiene.test.ts`, `tests/security/messaging-logs.test.ts` | Accepté ; la durée de conservation et l'accès aux journaux dépendent du déploiement (Abdelilah), non prouvés ici |
| I-05 | Fuite par l'assistant : donnée privée renvoyée par le fournisseur, lien d'hameçonnage, référence produit non autorisée | 3 / 2 : élevé | Mohamed (base), Abdelilah (adaptateur réel) | Un seul outil de lecture sur les annonces actives, liens neutralisés dans `reply`, références produit filtrées, aucune donnée de message ou d'utilisateur accessible à l'outil | `tests/assistant/security/chat-security.test.ts` | Accepté pour le fournisseur `mock` ; **ouvert** pour le fournisseur distant : `assistant-integration.md` liste ce que l'adaptateur doit garantir (séparation des prompts, budget de jetons) et il n'est pas encore livré |

### Déni de service (D)

| ID | Scénario | I / V | Propriétaire | Mitigation en place | Test de référence | Risque résiduel |
|---|---|---|---|---|---|---|
| D-01 | Inscriptions, recherches ou créations massives | 2 / 3 : élevé | Mohamed | Quotas par IP et par utilisateur avec `429` + `Retry-After`, comptés avant la validation, `TRUST_PROXY` contrôlé, pagination bornée, corps de 64 Kio | `tests/security/quotas.test.ts`, `tests/security/trust-proxy.test.ts`, `tests/integration/client-flows-quotas.test.ts`, `tests/unit/pagination.test.ts` | **Ouvert (RISK-03)** : seuils provisoires, non mesurés ; une IP partagée (NAT) épuise le quota de tous ses clients |
| D-02 | Rafale de messages ou sockets multiples | 2 / 2 : moyen | Anas (socket), Mohamed (quotas) | 30 messages/min par utilisateur et 40/min par conversation (REST et socket cumulés), enveloppe de 8 Kio, file de 16 envois et 33 rooms par socket | `tests/security/messaging-campaign.test.ts` (SEC-MSG-13, 14, 15), `tests/unit/message-quota.test.ts` | Ouvert : aucune limite du nombre de connexions Socket.IO par IP n'est prouvée dans la suite ; compteurs en mémoire, valables pour une seule instance |
| D-03 | Recherche coûteuse ou requête bloquante sur la base | 2 / 2 : moyen | Mohamed | Délai d'instruction de 3 s, réponse `503` neutre, recherche paginée | `tests/integration/products-search-timeout.test.ts`, `tests/integration/products-search.test.ts` | Accepté |
| D-04 | Panne de la base ou arrêt du processus en cours de requête | 3 / 2 : élevé | Mohamed | `/health` reste une sonde de vie, `503` neutre en moins de 7 s, rollback transactionnel, arrêt propre sur SIGTERM/SIGINT | `tests/integration/db-unavailable.test.ts`, `tests/integration/transaction-rollback.test.ts`, `tests/integration/shutdown.test.ts` | Accepté : une seule instance, pas de haute disponibilité |
| D-05 | Fournisseur IA lent, absent ou renvoyant une sortie mal formée ; assistant utilisé pour consommer des ressources | 2 / 2 : moyen | Mohamed (base), Abdelilah (fournisseur) | Délai unique borné (1 à 15 s), un tour à la fois par utilisateur, quotas IP et utilisateur, deux appels fournisseur au plus, `503` neutre sans réponse partielle | `tests/assistant/integration/chat-resilience.test.ts`, `tests/assistant/integration/chat-inflight.test.ts`, `tests/assistant/integration/chat-contract.test.ts` | Accepté en mode `mock` ; **ouvert** : pas de budget de jetons ni de coût tant que l'adaptateur distant n'existe pas |
| D-06 | Dépendance exploitée pour planter le serveur (Engine.IO) | 3 / 2 : élevé | Mohamed | `engine.io` ≥ 6.6.12 verrouillé (SEC-01) | `tests/security/dependency-advisories.test.ts` | Accepté |

### Élévation de privilèges (E)

| ID | Scénario | I / V | Propriétaire | Mitigation en place | Test de référence | Risque résiduel |
|---|---|---|---|---|---|---|
| E-01 | Rôle `ADMIN` demandé à l'inscription ou dans une mise à jour du profil | 3 / 2 : élevé | Mohamed | Rôle fixé à `USER` côté serveur, champs inconnus refusés | `tests/integration/auth-register.test.ts`, `tests/integration/users-me.test.ts` | Accepté ; aucun endpoint ne promeut un compte, la promotion se fait en base |
| E-02 | Utilisateur ordinaire ou admin accédant à une fonction ou un message privé sans droit explicite | 3 / 2 : élevé | Mohamed | Refus par défaut, `requireAuth` sur toute route privée, admin traité comme un tiers | `tests/security/security-matrix.test.ts`, `tests/security/route-inventory.test.ts`, `tests/integration/require-auth.test.ts` | Accepté |
| E-03 | Outil IA privilégié ou argument injecté (prompt injection directe ou indirecte, `deleteProduct`, URL interne) | 3 / 2 : élevé | Mohamed (base), Abdelilah (prompts) | Le modèle ne peut que proposer `searchProducts` ; outil inconnu refusé et journalisé, arguments supplémentaires refusés, `limit` borné, aucun outil réseau | `tests/assistant/security/chat-security.test.ts`, `tests/assistant/unit/orchestrator.test.ts`, `tests/assistant/unit/mock-provider.test.ts` | Accepté pour le `mock` ; l'adaptateur distant devra repasser ces tests (corpus adversarial d'Abdelilah) |
| E-04 | Compromission de l'application menant à des droits DB étendus | 3 / 1 : faible | Mohamed | Rôle applicatif sans attribut élevé (ni super-utilisateur, ni création de rôle ou de base) | `tests/integration/app-role.test.ts` | Accepté |
| E-05 | Origine web non autorisée appelant l'API avec des identifiants | 2 / 2 : moyen | Mohamed | CORS en liste blanche, origine `null` et sous-domaines piégés refusés | `tests/security/cors.test.ts`, `tests/security/headers.test.ts` | Accepté |

## 5. Risques ouverts

Ces lignes restent ouvertes à la date de ce document. Elles sont reprises de `security-register.md` ou propres à ce
modèle ; aucune n'est cachée dans le tableau précédent.

| ID | Menace(s) | Niveau | Propriétaire | Action restante |
|---|---|---|---|---|
| RISK-01 | R-04, T-06 | moyen | Abdelilah, Mohamed | Brancher une alerte sur les événements `security.*` côté exploitation |
| RISK-02 | R-03 | moyen | Anas | Journaliser les refus Socket.IO (changement proposé dans `team-sync.md`) |
| RISK-03 | D-01, S-06 | moyen | Mohamed, Abdelilah | Mesurer les seuils de quotas ; règle `TRUST_PROXY` derrière un proxy |
| RES-01 | S-01 | faible | Mohamed | Aucune rotation planifiée des secrets JWT ; procédure à écrire dans le guide d'exploitation |
| RES-02 | S-07 | moyen | Abdelilah | Fournir et prouver la terminaison TLS du déploiement |
| RES-03 | D-02 | moyen | Anas, Mohamed | Limite de connexions Socket.IO par IP et compteurs partagés si plusieurs instances |
| RES-04 | I-05, D-05, E-03 | moyen | Abdelilah | Adaptateur fournisseur distant : tests adverses, budget de jetons, prompts versionnés |

`RES-*` sont de nouveaux identifiants posés par ce document ; `RISK-*` viennent du registre de la phase 7.

## 6. Limites de ce modèle

- Les niveaux impact/vraisemblance sont des estimations, sans données d'incident ni mesure de charge.
- Les tests cités prouvent un comportement sur le serveur de test (HTTP et Socket.IO réels, PostgreSQL de test). Ils ne
  prouvent pas la configuration du déploiement (TLS, proxy, sauvegardes, rétention des journaux).
- Le fournisseur d'assistant réel n'existe pas encore dans le dépôt : toute la ligne TB4 est évaluée sur le `mock`.
- Le modèle doit être revu à chaque nouvel endpoint, événement Socket.IO ou accès à un fournisseur externe
  (spécification, section 8).
