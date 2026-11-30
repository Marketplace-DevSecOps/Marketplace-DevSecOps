# Messagerie : audit du backend et livraison attendue de Mohamed

Mise à jour après livraison : develop à 840f861 contient désormais produits, conversations, messages, quota partagé et montage Socket.IO. Le DTO Conversation livré est buyer/seller/lastMessage ; le mobile s'y aligne dans l'étape [gestionnaire Socket.IO](socket-mobile.md). Les absences et écarts décrits ci-dessous concernent l'audit historique à 00d5f295. Les scénarios d'acceptation restent utiles et ne sont pas déclarés validés par une lecture de code ou par les nouveaux doubles mobiles.

Audit du 30 novembre 2026. Destinataires : Mohamed pour les services backend, Anas pour le mobile/protocole et Hanane pour l'intégration Web. Ce document prépare leur intégration ; il ne déclare aucune route de messagerie disponible.

Complément ultérieur : une [couche Socket.IO injectable](couche-socketio.md) existe maintenant localement avec tests du transport. Les constats ci-dessous décrivent la révision auditée ; les services de persistance/participation/quota restent absents et le bootstrap applicatif ne monte pas ce transport. Les ports injectables ne sont pas des implémentations de ces services.

Complément mobile ultérieur : le [contact et la liste des conversations](conversations-mobile.md) acceptent désormais en mode réel le DTO Conversation publié role/counterpart. Le rejet de ce DTO constaté dans D-01 ci-dessous est donc corrigé côté consommateur. L'ancien format buyer/seller/lastMessage demeure propre au mock ; l'aperçu réel et l'accord collectif D-01/D-02 restent à décider. Les services REST sont toujours absents à develop 40f10ef et aucun parcours réel n'est déclaré validé.

## Périmètre réellement examiné

Source distante figée : develop à [00d5f295b59e2bc54560959f2c6ad53d793cdaba](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/tree/00d5f295b59e2bc54560959f2c6ad53d793cdaba). Ont été lus le routeur, le démarrage HTTP, les contrats, Prisma et la migration initiale, les sessions, les middlewares d'authentification/quota, les tests concernés et le document backend team-sync.

Lors du premier audit, la copie Git locale était à 7271595ac56ea0d905a2b6738e3d8aaa4d04e998 et son routeur ne montrait que health ; les fichiers distants ont donc servi de référence. Le pull manuel a ensuite placé la copie locale à 00d5f295b59e2bc54560959f2c6ad53d793cdaba, identique à develop au moment de la reprise. La nouvelle vérification locale confirme les constats ci-dessous : modules auth/categories/health/users présents, quatre opérations conversations/messages encore marquées not-implemented, aucune dépendance Socket.IO et aucun module métier de messagerie.

Les autres branches publiées ont aussi été inventoriées : feat/ci_cd à fdae987dcb6063d542c69afab04e320bdde8cb87 ; staging et production à 774d52a1f5e04d737cc2657f5ca467107ac445d1. Leurs arborescences ne contiennent pas de module de messagerie. La seule PR ouverte concerne Docker/CI. Ce constat couvre le code publié consulté, pas un travail non poussé sur un autre poste.

Aucun backend, mécanisme d'authentification, modèle ou migration supplémentaire n'est créé par cette étape. Les seules modifications portent sur docs/anas/.

## Résultat de la vérification

| Élément demandé | Présence constatée | Ce qui n'est pas encore fourni |
|---|---|---|
| Conversations et participants | Modèles Conversation et ConversationParticipant, relations, index et CHECK SQL. | Aucun repository, service, schéma exécutable de requête, mapper Conversation ou route métier monté. |
| Conversation unique par produit/acheteur/vendeur | Index unique sur (productId, buyerId, sellerId), CHECK acheteur différent du vendeur, tests SQL présents. | Création transactionnelle, traitement de course et retour de l'existante ; création/cohérence des deux participants. |
| Historique paginé et reprise | Helpers Page/buildPage/decodeCursor ; afterSeq décrit dans OpenAPI. | Requête autorisée de messages, curseur spécifique, pages seq ASC et reprise réellement servies. |
| Envoi REST de secours | POST /conversations/{id}/messages décrit dans OpenAPI, x-status: not-implemented. | Handler et service de persistance réutilisable par Socket.IO. |
| clientMessageId et idempotence | Colonne et unique (senderId, clientMessageId), contrat UUID v4 et tests d'unicité SQL. | Retour du même message, vérification du contenu et des droits, 409 en conflit, courses REST/socket. |
| Numéro séquentiel serveur | lastMessageSeq, Message.seq positif et unique (conversationId, seq). | Allocation transactionnelle, mise à jour du compteur et rollback sans incrément perdu. |
| Autorisations | JWT vérifié et session/compte actifs en base via requireAuth ; rôle relu en base. | Contrôle de participation sur chaque opération et chaque destinataire ; absence de privilège de lecture des messages pour un admin tiers. |
| Quotas | Limiteurs de tentatives de connexion Web/mobile partagés, avec Retry-After. | Aucun quota de conversation, d'envoi ou de join ; aucun compteur REST/socket commun. |
| Révocation de session | Rotation, révocation de famille et hook SessionEvents.onRevoked après écriture ; tests présents. | Abonné temps réel, fermeture des sockets et suppression effective des destinataires révoqués/expirés/désactivés. |
| Socket.IO | Protocole documentaire et point d'injection des événements de session. | Aucune dépendance socket.io côté serveur ni socket.io-client côté mobile, aucun serveur, handshake, room ou handler. |

Le routeur distant monte health, auth, users et categories. OpenAPI conserve les quatre opérations conversations/messages au statut not-implemented, phase 5. Le fichier TypeScript dto.ts ne définit pas encore de ConversationDto ou MessageDto ni leurs mappers, même si OpenAPI décrit leurs formes futures. Un modèle ou une description OpenAPI n'est pas une implémentation d'API.

## Preuves de code et portée des tests existants

Les liens GitHub ci-dessous visent tous la révision auditée, pour éviter de confondre le backend local ancien avec develop.

| Source consultée | Ce qu'elle prouve par lecture |
|---|---|
| [Routeur API](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/src/app/routes.ts), [serveur HTTP](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/src/server.ts), [package backend](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/package.json) | Routes montées et absence d'attachement Socket.IO. |
| [Schéma Prisma](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/prisma/schema.prisma), [migration initiale](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/prisma/migrations/20261124171536_init/migration.sql) | Tables, uniques, CHECK, clés étrangères et types existants à réutiliser. |
| [Tests de contraintes](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/tests/integration/db-constraints.test.ts) | Tests écrits contre Prisma pour doublons de conversation, clé d'expéditeur et séquence. Ils n'appellent pas un service de messagerie. |
| [OpenAPI](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/src/contracts/openapi.yaml), [DTO exécutables](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/src/contracts/dto.ts), [pagination](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/src/contracts/pagination.ts) | Contrats et helpers disponibles ; mappers métier de messagerie absents. |
| [requireAuth](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/src/middlewares/requireAuth.ts), [tests requireAuth](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/tests/integration/require-auth.test.ts) | Base commune JWT + session active + compte actif, avec tests de révocation, expiration et propriétaire de session. Aucun contrôle de participant n'en découle automatiquement. |
| [Sessions service](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/src/modules/auth/sessions.service.ts), [repository](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/src/modules/auth/sessions.repository.ts), [tests sessions](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/tests/integration/sessions.test.ts) | Rotation, révocation et vérification de session existantes ; tests écrits sur les événements après révocation. |
| [SessionEvents](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/src/modules/auth/session-events.ts), [injection createApp](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/src/app/createApp.ts), [tests événements](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/tests/unit/session-events.test.ts) | Point d'abonnement prêt ; notification locale au processus, pas une déconnexion Socket.IO déjà réalisée. |
| [Limiteurs](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/src/middlewares/rateLimit.ts), [routes auth](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/src/modules/auth/auth.routes.ts), [tests abus login](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/backend/tests/security/auth-abuse.test.ts) | Quotas limités au login : 5 échecs/minute par courriel normalisé/IP, 20 par IP, MemoryStore par processus. |
| [Synchronisation d'équipe](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/docs/backend/team-sync.md), [plan backend](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/00d5f295b59e2bc54560959f2c6ad53d793cdaba/docs/plan/ELKHANFAF_phases.md) | Décisions adoptées dans la cible phase 5 et décisions encore ouvertes. |

Les tests backend cités ont été lus, pas exécutés dans cet audit. Les comptes rendus backend antérieurs ne constituent pas une nouvelle preuve d'exécution. Aucun nouveau test d'intégration d'une route de messagerie réelle n'est ajouté faute d'implémentation à appeler ; les scénarios ci-dessous sont les tests à livrer avec ces services. Les 300 tests mobiles de l'étape précédente ne prouvent ni transactions PostgreSQL ni autorisations de messagerie.

## Écarts de contrat à résoudre avant branchement

| Décision | Backend publié / OpenAPI | Mobile et documentation Anas | Action requise |
|---|---|---|---|
| D-01 Conversation | id, productId, role, counterpart, lastMessageSeq, createdAt, updatedAt ; pas de dernier message. | buyer, seller, lastMessage et autres champs ; schéma strict et mock sur cette forme. | Bloquant : Mohamed, Anas et Hanane fixent une seule forme. Référence publiée actuelle : OpenAPI. Le client actuel rejetterait sa Conversation comme invalid_response. |
| D-02 Contact de son propre produit | 400 selon OpenAPI. | 403 FORBIDDEN dans le contrat proposé et le mock. | Retenir explicitement un statut/code commun ; aligner le mock et les tests après décision. L'interface ne doit pas annoncer un contact réussi dans l'intervalle. |
| D-03 Historique | afterSeq adopté dans OpenAPI ; exclusif avec cursor. | Services et schémas mobiles déjà préparés. | Implémenter le schéma exécutable, le curseur par conversation et la requête seq ASC ; l'accord documentaire ne vaut pas endpoint. |
| D-04 Envoi | UUID v4 clientMessageId, CRLF/CR vers LF puis trim, 1..2000 points de code et 8 Kio adoptés dans la cible OpenAPI. | Validation mobile et mock REST existants. | Même normalisation serveur pour REST/socket et mappers à liste blanche. Fixer le cadrage exact des 8 Kio côté Socket.IO. |
| D-05 Quotas | Plan phase 5 : 30 msg/min ; aucun compteur métier. | Contrat proposé : 30 tentatives/min/utilisateur, renvois inclus, commun REST/socket. | Confirmer ce qui est compté, la fenêtre, le budget par conversation/join et le comportement multi-instance. |

Le document backend team-sync laisse D-01/D-02 ouverts et adopte D-03/D-04 ainsi que le protocole d'événements pour la phase 5. Aucun changement unilatéral de l'authentification ou de la base n'est nécessaire pour constater ces écarts. Ce document ne déclare pas un nouvel accord collectif.

La cible Conversation actuellement publiée est :

```ts
type Conversation = {
  id: string;
  productId: string;
  role: 'BUYER' | 'SELLER';
  counterpart: { id: string; displayName: string };
  lastMessageSeq: number;
  createdAt: string;
  updatedAt: string;
};
```

La proposition Anas incluant buyer/seller/lastMessage reste dans [rest-mobile.md](rest-mobile.md). Si elle est retenue à la place, OpenAPI, mappers, contrôles de fuite et tests doivent être alignés ensemble. Si OpenAPI reste la cible, Anas adaptera son schéma et son mock avant le branchement réel. Ne pas maintenir deux DTO concurrents sur le même endpoint.

## Livraison REST attendue de Mohamed

Base /api/v1 ; authentification existante obligatoire. Identités et participants dérivés de la session et du produit, jamais d'un champ libre envoyé par le client.

| Opération à livrer | Entrée stricte et résultat attendu |
|---|---|
| POST /conversations | Corps { productId }. 201 pour création ; 200 et même id si déjà existante. Produit absent/retiré : 404. Acheteur = vendeur : D-02. |
| GET /conversations | limit/cursor seulement. 200 Page<Conversation> limitée aux conversations de la session. Aucun filtre userId libre. DTO selon D-01. |
| GET /conversations/:id/messages | limit et cursor OU afterSeq. 200 Page<MessageDto> autorisée, seq ASC, reprise exclusive strictement après afterSeq. |
| POST /conversations/:id/messages | Corps { clientMessageId, body }. 201 après nouveau commit ; 200 et message canonique identique en renvoi ; 409 si même clé/expéditeur avec autre contenu normalisé ou autre conversation autorisée. |

MessageDto : id, conversationId, senderId, body, clientMessageId, seq et createdAt. Le serveur fournit id, senderId, seq et date ; le client ne peut pas les imposer. Date UTC sérialisée avec millisecondes pour correspondre aux schémas mobiles existants. Aucun champ de compte sensible ni rôle serveur dans les messages.

Pagination : limite par défaut 20, maximum 100 ; curseur opaque base64url canonique de 512 caractères maximum, validé avec les helpers existants. L'historique utilise afterSeq entier 0..2147483647, défaut 0 ; cursor et afterSeq ensemble sont invalides. Le curseur spécifique inclut le scope de la route, la conversation et la position seq, sans pouvoir élargir les droits. Une position supérieure au dernier numéro renvoie { items: [], nextCursor: null }.

Le tri de la liste de conversations reste à figer avec Hanane ; proposition existante createdAt DESC puis id DESC, stable malgré les nouveaux messages. Les pages suivantes gardent le même contexte. L'historique suit nextCursor jusqu'à null et conserve le contrôle de participation sur chaque page.

Erreurs : format commun ErrorBody, corrélation neutre, 400 pour champ/query/UUID invalide, 401 pour session refusée, même 404 pour conversation inconnue ou tiers, 409 pour conflit de clé, 413 pour enveloppe trop grande, 429 avec Retry-After, erreurs 5xx neutres. Aucune réponse d'erreur ne révèle un message ou la présence d'une conversation privée. Réponses privées et erreurs : Cache-Control: no-store. L'exposition REST de Retry-After par CORS existe déjà.

## Invariants du service partagé à implémenter

### Création de conversation

Réutiliser Conversation, ConversationParticipant, Product et User. Dans une opération transactionnelle, vérifier la session, le produit actif, le vendeur dérivé du produit et l'acheteur issu de la session ; créer/retrouver la conversation et exactement ses deux participants BUYER/SELLER. Une course sur l'unique existant doit retrouver la conversation autorisée après résolution du conflit, sans participants partiels ni réponse 500 de doublon.

Les index des participants imposent au plus un rôle et un utilisateur par conversation. Ils ne garantissent pas à eux seuls la présence de deux lignes ni leur correspondance avec buyerId/sellerId. Les clés étrangères ne garantissent pas que Conversation.sellerId soit celui du produit. Ces invariants relèvent du service et de ses tests, sans refonte du schéma.

### Persistance, séquence et idempotence

Utiliser un unique service d'envoi appelé par REST et Socket.IO. Revalider session et participation avant toute recherche de doublon susceptible de révéler du contenu.

Pour chaque nouvel envoi, allouer seq depuis Conversation.lastMessageSeq, insérer le message et mettre à jour la conversation dans la même transaction. L'unique (conversationId, seq) empêche une collision mais ne crée pas la séquence ; l'unique (senderId, clientMessageId) empêche une deuxième ligne mais ne produit pas le retour idempotent. Les courses d'unicité doivent être relues après rollback puis classées comme doublon identique ou conflit.

Un renvoi identique conserve id, seq, createdAt et texte normalisé ; il n'alloue rien et ne provoque pas une nouvelle création/diffusion métier. Une réutilisation avec autre conversation autorisée ou autre texte répond 409 sans dévoiler le message associé. Deux expéditeurs ont des espaces de clés distincts. Les numéros ne sont pas calculés par count ou par l'horloge cliente. Un rollback n'avance pas le compteur. L'épuisement de l'entier PostgreSQL doit échouer proprement, sans boucler ou recycler un numéro.

Accusé de succès et message:created seulement après commit. Un arrêt entre commit et diffusion ne doit pas faire perdre le message à l'historique : le rattrapage REST et le renvoi de même clé réconcilient l'état. La présence du hook de session n'apporte aucune garantie de diffusion durable des messages.

### Autorisations, contenu et quotas

Vérifier les participants sur création, liste, historique, join, leave, send et réception/diffusion. Un admin non participant reste un tiers. Une room calculée par le serveur ne remplace jamais cette autorisation. Contrôler aussi le compte actif et la session active ; ne pas réutiliser simplement l'identifiant annoncé par le client.

Normaliser CRLF/CR vers LF puis trim ; contrôler le vide, les 2000 points de code Unicode et les 8 Kio UTF-8 sans troncature. Ne pas interpréter HTML ou liens du contenu. Le logger HTTP existant ne journalise pas automatiquement les corps ; sa protection des secrets ne dispense pas les futurs handlers de s'interdire tout journal manuel de body/message ou jeton.

Le quota d'envoi D-05 doit être commun aux deux transports et attribué au compte authentifié. Les tentatives répétées et l'alternance REST/socket ne doivent pas le contourner. Le quota login existant ne remplit pas ce besoin. Pour plusieurs processus, un stockage de compteurs et une stratégie de propagation communs seront nécessaires ; la MemoryStore actuelle et SessionEvents sont locaux au processus. Aucun composant distribué n'est installé dans cet audit.

## Points prêts pour Socket.IO et branchement restant

| Fondation prête par lecture | Branchement restant avant toute revendication temps réel |
|---|---|
| createAccessTokenService.verify vérifie signature, algorithme, émetteur, audience et expiration ; findActiveSession vérifie la base. | Adaptateur handshake et contrôles d'opération/réception réutilisant ces fonctions, sans second système de jetons. Le middleware Express ne protège pas automatiquement Socket.IO. |
| AppOptions.sessionEvents permet d'injecter une instance partagée à createApp et aux services de session. | Le futur bootstrap doit créer/injecter la même instance et abonner le transport via onRevoked. Une instance indépendante manquerait les révocations. |
| Événement { userId, familyId, sessionIds, reason: logout ou reuse } émis pour les lignes nouvellement révoquées après écriture. | Relier chaque socket à sa session vérifiée, retirer ses abonnements/destinataires et la fermer ; tester la course révocation/diffusion. |
| Rotation et vérification de session déjà implémentées. | Gestion des sockets expirées et comptes désactivés. Ces cas ne sont pas des événements onRevoked actuels ; vérifier les droits avant émission et définir la fermeture des connexions devenues invalides. |
| Contrat [messagerie-temps-reel.md](messagerie-temps-reel.md) adopté comme cible documentaire dans team-sync. | Choix de versions client/serveur compatibles, montage HTTP, namespace / et chemin /socket.io, contrôles d'origines polling/upgrade et handlers réels. |

L'interface verify renvoie actuellement userId et sessionId, sans exp. Ne pas lui attribuer une planification d'expiration des sockets déjà livrée. Le futur adaptateur doit réutiliser la validation cryptographique existante pour interdire toute réception après expiration ; tout besoin de métadonnée d'expiration vérifiée se traite avec Mohamed, sans se fier à une simple lecture non vérifiée du JWT. Une rotation ne vaut pas révocation de toutes les anciennes lignes : la politique de session existante demeure applicable.

Contrat de transport cible : accès dans auth.accessToken, jamais refresh ou jeton en URL ; conversation:join/leave avec conversationId ; message:send avec conversationId/clientMessageId/body ; accusé { ok: true, data } ou { ok: false, error } et retryAfterSeconds sur quota ; message:created avec MessageDto direct. Le serveur calcule les rooms. Les identités ne viennent jamais du payload. Les détails restent ceux de messagerie-temps-reel.md et les décisions D-01/D-02 doivent précéder les schémas finaux.

SessionEvents possède des listeners locaux et ne garantit pas une propagation entre instances ou après redémarrage. Tant que cette limite n'est pas traitée et testée, ne pas revendiquer de révocation temps réel multi-instance. Les contrôles en base lors des opérations et réceptions restent obligatoires même si l'événement de fermeture est manqué.

## Scénarios d'acceptation à livrer avec le backend réel

Jeu fictif : A acheteur, B vendeur du produit P actif, C tiers, D admin non participant ; deux sessions de A ; une autre conversation autorisée de A pour les conflits inter-conversations. Base PostgreSQL de test isolée avec les migrations existantes ; aucune base de développement/production à effacer. Les scénarios ci-dessous sont à implémenter et exécuter, pas des tests actuellement réussis.

| ID | Déclencheur et observation | Critère attendu |
|---|---|---|
| INT-MSG-01 | 20 créations concurrentes de A sur P, y compris depuis deux instances si déploiement multiple. | Une conversation et exactement les deux participants corrects ; un id commun, 201 pour la création, 200 pour la retrouvaille ; aucune ligne partielle. |
| INT-MSG-02 | Corps avec buyerId, sellerId, participants, senderId, rôle ou seq ; tentative de créer sur son produit ou sur un produit retiré. | Champs supplémentaires refusés, propriétaire dérivé du produit ; cas propre produit selon D-02, produit absent/retiré 404. |
| INT-MSG-03 | A et B listent ; C et D devinent l'id puis demandent historique/join/leave/send. | A/B voient seulement leurs conversations ; C/D n'obtiennent ni contenu ni événement ; même 404 que pour id inconnu. |
| INT-MSG-04 | 205 messages, pages de 100, puis reprise afterSeq=150. | Pages 100/100/5 sans doublon ; reprise strictement >150 en ordre croissant ; limites et nextCursor corrects. |
| INT-MSG-05 | afterSeq au-delà du dernier, afterSeq négatif, cursor+afterSeq, curseur malformé ou d'une autre conversation, query répétée. | Page vide pour le dépassement valide ; 400 pour les entrées invalides ; aucun élargissement des droits par curseur. |
| INT-MSG-06 | Même clé/texte via REST puis socket, ordre inverse et 20 appels concurrents. | Un seul message en base ; id/seq/date/texte stables ; 201 puis 200 ; aucun incrément ou nouvelle diffusion métier sur doublon. |
| INT-MSG-07 | Même clé avec autre texte normalisé ou autre conversation autorisée ; même clé par un autre expéditeur. | 409 pour conflit du même expéditeur, sans contenu associé ; espace de clés distinct pour l'autre utilisateur autorisé. |
| INT-MSG-08 | 20 nouvelles clés envoyées concurremment dans une conversation. | Séquences distinctes et contiguës 1..20, compteur à 20, ordre canonique de l'historique ; pas d'allocation locale. |
| INT-MSG-09 | Erreur de test après réservation du numéro et avant fin de transaction. | Rollback intégral, compteur inchangé, aucune ligne ni diffusion ni faux accusé de succès ; renvoi possible avec même clé. |
| INT-MSG-10 | Commit réussi puis perte d'accusé, arrêt avant diffusion, reconnexion. | Renvoi de même clé retrouve le message ; historique le récupère ; rendu mobile/Web unique après fusion et reprise. |
| INT-MSG-11 | Message temps réel reçu pendant les pages REST, accusé avant/après événement, seq 12 reçu avant 11. | Fusion sans doublon ; repère contigu maintenu à 10 tant que 11 manque ; récupération du trou avant confirmation de synchronisation. |
| INT-MSG-12 | JWT invalide/expiré, sid d'une autre identité, session révoquée ou compte désactivé. | Refus neutre ; aucun accès ni réception privée, même pour une socket précédemment jointe. |
| INT-MSG-13 | Logout mobile/Web ou détection de reuse pendant socket ouverte ; diffusion simultanée. | Révocation persistée et sockets concernées exclues/fermées ; aucun événement privé après la frontière d'autorisation convenue ; autres familles non concernées conservées. |
| INT-MSG-14 | Plus de 30 tentatives/minute en alternant REST et socket, renvois inclus si D-05 confirmé. | Quota commun, 429/accusé RATE_LIMITED neutres et délai exploitable ; aucune remise à zéro par changement de transport/instance. |
| INT-MSG-15 | Vide après normalisation, CRLF, emoji, 2000/2001 points de code et enveloppes juste sous/au-dessus des 8 Kio. | Même texte normalisé et mêmes refus sur les deux transports ; aucune troncature ou journal de contenu privé. |
| INT-MSG-16 | Logout A puis login B avec ACK, historique ou événement de A en retard ; mobile vers Web et retour. | Aucun état privé de A dans B ; flux croisé canonique seulement chez les participants ; abonnements précédents supprimés. |

Les mesures de course doivent identifier le moment de commit, de révocation et d'autorisation de diffusion. Un test qui attend seulement un disconnect sans vérifier l'absence de contenu reçu ne valide pas INT-MSG-13. La livraison réelle doit fournir commit backend, versions Socket.IO, base isolée/migrations, commandes, résultats et limites par plateforme, avec preuves expurgées de jetons et de contenu privé.

## Ce qui peut avancer côté mobile

| Niveau | État réel et travail permis |
|---|---|
| Déjà présent | Services REST conversations/messages, schémas d'entrée/réponse, annulation, erreurs/quota, session mémoire/SecureStore et nettoyage privé. Conversation reste incompatible avec D-01 publié. |
| Déjà simulé | Adaptateur REST déterministe et données fictives dans mobile/src/services/mock ; tests api-services d'envoi idempotent, reprise afterSeq et tiers refusé. Il s'agit uniquement d'une simulation en mémoire. |
| Simulable ensuite | Écrans de messagerie, états pending/confirmed/failed, fusion d'ACK/événements/pages, dédoublonnage, trous, délais, erreurs et changement A/B avec flux artificiels clairement marqués. Ces écrans et ce coordinateur Socket.IO ne sont pas livrés par cet audit. |
| Requiert le backend réel | Transactions, cohérence des participants, séquences concurrentes, idempotence REST/socket, autorisations effectives, quota partagé, expiration/révocation pendant réception et interopérabilité mobile/Web. |

Les routes conversations du mobile restent provisoires et Contacter reste désactivé. Aucun client Socket.IO n'est installé ni connecté. Un mock qui crée un message ou refuse C ne valide pas une permission serveur, une transaction, une révocation ou un quota réel.

## Ordre de livraison et vérification de cet audit

1. Mohamed, Anas et Hanane figent D-01/D-02, tri des conversations, quotas et cadrage des enveloppes.
2. Mohamed ajoute dans le backend existant les mappers/services transactionnels et les quatre opérations REST, en réutilisant l'authentification, les tables et les contraintes présentes ; il livre les tests PostgreSQL correspondants.
3. Anas aligne la frontière mobile sur le DTO convenu et ajoute les tests d'intégration HTTP contre ces services réellement montés. Les simulations restent identifiées séparément.
4. Mohamed et Anas branchent Socket.IO sur le même service d'envoi et la même instance SessionEvents ; Hanane vérifie les parcours Web/mobile ; les scénarios INT-MSG sont exécutés avant de déclarer le temps réel prêt.

Vérification effectuée ici : lecture de sources au commit figé, inventaire des branches publiées, rapprochement des contrats et repérage des scénarios manquants. Aucune suite backend ni essai réseau/Socket.IO/PostgreSQL n'est exécuté dans cette étape documentaire.

Contrôles réussis après le pull : 68 liens documentaires locaux résolus, 23 références GitHub vérifiées dans l'arborescence du commit figé, 16 scénarios d'acceptation distincts, blocs de code fermés, UTF-8 et absence d'espaces finaux. L'empreinte SHA-256 des 201 fichiers backend/mobile suivis ou non ignorés a été comparée avant/après restauration de la documentation et reste identique : aucun code de ces applications n'a été modifié par cette reprise.

Le document et ses cinq pages de référence ont été restaurés sélectivement depuis la sauvegarde avant pull. Les fichiers mobiles déjà publiés n'ont pas été réappliqués et le stash a été conservé. Le livrable demandé lorsque les services manquent est donc disponible localement ; l'intégration réelle reste conditionnée à la livraison backend décrite ci-dessus.
