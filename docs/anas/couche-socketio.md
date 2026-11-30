# Couche Socket.IO de messagerie

Complément ultérieur à develop 840f861 : Mohamed a maintenant livré les services partagés et le montage `createRealtime`/`server.ts`, réutilisant ce transport sans modification. Les blocages décrits ci-dessous concernent la révision initiale. Le [gestionnaire mobile Socket.IO](socket-mobile.md) est désormais relié au protocole ; ses tests en simulation ne valident pas PostgreSQL ni la révocation sur le serveur réel.

Étape du 30 novembre 2026, après vérification de develop à 00d5f295. Le backend partagé contient toujours auth, categories, health et users ; les services conversations/messages de Mohamed restent absents. Cette livraison ajoute uniquement le transport Socket.IO et ses tests. Elle ne crée aucun repository, table, migration, logique d'allocation de séquence ou stockage de messages.

## Périmètre livré et activation

Le module backend/src/modules/realtime/messaging.socket.ts exporte attachMessagingSocket(httpServer, dependencies). Il s'attache à un serveur HTTP existant, chemin /socket.io et namespace /, sans créer une seconde API ou un serveur de persistance. Le bootstrap server.ts reste inchangé : aucun endpoint Socket.IO applicatif n'est activé tant que les services réels et leur montage REST partagé manquent.

Socket.IO serveur et client de test utilisent 4.8.4, même version de protocole 4.x. socket.io est une dépendance backend et socket.io-client une dépendance de développement réservée aux tests. Le lockfile npm conserve les URL de registre et les intégrités ; aucune dépendance mobile n'est ajoutée. Les versions ont été vérifiées dans les métadonnées npm disponibles en cache et l'API dans la documentation officielle.

Les essais d'installation npm via le réseau ont échoué avec ECONNRESET. Le lockfile a été généré avec npm Arborist à partir des métadonnées en cache ; les archives utilisées localement ont été contrôlées avec leurs intégrités. Cela permet les tests du transport ; toutes les dépendances du backend actualisé ne sont pas disponibles localement.

## Dépendances obligatoires et blocages

| Injection | Utilisation et état |
|---|---|
| tokens.verify | Interface du service JWT de Mohamed existant. Signature, émetteur, audience et expiration restent sa responsabilité ; aucune vérification JWT parallèle. |
| sessions.findActiveSession | Interface existante de vérification du compte et de la session en base. Requise au handshake, sur les opérations et avant chaque livraison. |
| sessionEvents | La même instance que celle injectée dans createApp et le service de sessions. Les événements de révocation marquent immédiatement les connexions concernées comme invalides et les déconnectent. |
| messaging.requireParticipant(userId, conversationId) | Port d'intégration requis, sans implémentation fournie. Le futur service de Mohamed doit vérifier la participation, refuser le tiers avec NOT_FOUND et retourner lastMessageSeq. |
| messaging.consumeSendAttempt(userId) | Port obligatoire du compteur d'envoi commun REST/socket. Aucun limiteur métier de remplacement n'est créé. Une erreur MessagingRateLimitError transporte retryAfterSeconds. |
| messaging.send(input) | Port obligatoire de la même logique métier que le futur envoi REST. Retour seulement après commit : { message, created }. created=false pour un doublon identique ; séquence/idempotence/persistance restent entièrement dans ce service. |

Ces trois ports métier décrivent la frontière nécessaire au transport ; ils ne prétendent pas être des services déjà livrés par Mohamed. Les fonctions manquantes font échouer l'attachement avant l'ouverture du transport. Les contraintes et les scénarios de persistance restent ceux de [integration-messagerie-backend-mohamed.md](integration-messagerie-backend-mohamed.md).

Le DTO de conversation à figer entre OpenAPI et le mobile reste bloquant pour la liste/création des conversations. Le transport utilise seulement conversationId et lastMessageSeq pour join/leave ; il ne résout pas arbitrairement ce désaccord. Le budget métier et les règles de quota partagé restent aussi à finaliser avec Mohamed.

## Authentification, opérations et livraison

Le jeton d'accès est accepté exclusivement dans auth.accessToken, objet strict et borné. Les identités ajoutées au handshake sont rejetées. Le jeton n'est jamais lu depuis l'URL ou Authorization ; les paramètres de query non Engine.IO sont refusés. L'Origin est contrôlé pour le polling et le handshake WebSocket ; une application native sans Origin doit toujours présenter un accès et une session valides.

Les refus Socket.IO produisent connect_error avec data.error reprenant code, message neutre et correlationId. Un refus au niveau Engine.IO, notamment query interdite ou Origin refusée, peut rester une erreur de transport sans enveloppe métier. Aucune exception brute, stack, chaîne de connexion, contenu privé ou jeton n'est journalisé ou renvoyé par l'adaptateur.

| Événement | Comportement |
|---|---|
| conversation:join | Entrée stricte { conversationId }, identité/session/participation revérifiées ; room calculée conversation:UUID ; accusé { conversationId, lastMessageSeq }. Une seconde vérification après join empêche une révocation en cours de réinstaller l'abonnement. |
| conversation:leave | Même entrée et contrôles ; quitter une room déjà quittée reste idempotent pour un participant. Aucun participant n'est supprimé en base. |
| message:send | Entrée stricte { conversationId, clientMessageId, body }. senderId est toujours celui de la session ; tout expéditeur, rôle, room ou numéro injecté est refusé. Normalisation CRLF/CR vers LF puis trim, 1..2000 points de code et enveloppe applicative 8 Kio. |
| message:created | Émis côté serveur après retour de persistance confirmé. Le client ne peut pas le publier comme écriture. Le DTO est validé, lié à l'envoi attendu et livré individuellement aux seuls abonnés encore autorisés. |

Accusés : { ok: true, data } ou { ok: false, error }, avec retryAfterSeconds positif pour une erreur de quota correspondante. Le message est celui du catalogue d'erreurs existant, y compris si une AppError porte un message personnalisé. Une erreur interne ou un DTO de persistance invalide ne devient pas un succès ou un événement. Les opérations sans accusé conforme sont ignorées pour ne pas déclencher une mutation sans le protocole attendu.

Le service partagé reçoit senderId dérivé de la session et le texte normalisé. Il doit revalider les droits au moment de la transaction, gérer les courses, allouer seq et retourner le message canonique. Le transport n'écrit jamais directement en base. Il n'effectue aucune nouvelle tentative automatique d'envoi. Après commit, la session de l'émetteur est vérifiée avant l'accusé ; si elle a disparu entre-temps, le résultat client peut rester indéterminé et devra être retrouvé par l'historique/idempotence.

publishCommitted(receipt) est le point d'entrée interne pour le futur adaptateur REST, après le même commit. created=false ne rediffuse rien. Le futur montage doit appeler la publication une seule fois pour une création réelle ; ce module ne remplace pas l'idempotence transactionnelle. Chaque destinataire est revérifié pour la session et la participation, même s'il se trouve déjà dans la room. Un refus retire cet abonnement sans fournir de contenu privé.

Les opérations d'une socket sont sérialisées, avec au plus 16 opérations en attente et 32 conversations jointes. Ces limites du transport ne remplacent pas le quota métier partagé. Une vérification périodique de session complète les contrôles par opération et livraison ; les vérifications périodiques d'une même socket ne se chevauchent pas. close() arrête ce minuteur, désabonne le hook de révocation et ferme Socket.IO ainsi que le serveur HTTP attaché, conformément au comportement de io.close ; le futur bootstrap doit coordonner cet arrêt commun.

## Montage restant à effectuer avec Mohamed

Quand les trois services métier existent réellement : créer le serveur HTTP partagé, construire une instance SessionEvents, l'injecter à createApp et au service de sessions, puis transmettre la même instance au transport. Injecter les services JWT/sessions existants et l'adaptateur du service métier utilisé par REST. Brancher publishCommitted après les créations REST et close() au cycle d'arrêt commun.

Aucun exemple de montage ne fournit un faux service d'envoi ou une autorisation permissive. Le démarrage applicatif actuel garde donc ses protections et son absence de messagerie réelle. Le module est local à un processus ; les rooms, révocations et publications entre plusieurs instances demandent un montage distribué et des tests dédiés. Une course entre modification de droits en base et livraison exige également les garanties du service réel ; les doubles de tests ne la valident pas.

## Tests et vérifications

Depuis backend/, npm run test:realtime utilise vitest.realtime.config.ts. Cette configuration n'exécute pas globalSetup, ne se connecte pas à PostgreSQL et ne réinitialise aucune base. Les connexions Socket.IO locales, polling/WebSocket, rooms, accusés et événements sont réels ; identité/JWT, session, participation, quota et persistance sont des doubles explicites dans le test. La cryptographie et les transactions ne sont pas validées par ces essais.

Les scénarios couvrent connexion malformée/refusée, session révoquée, jeton en URL, Origin interdit, join interdit, leave idempotent, room dérivée, expéditeur forgé, attente de commit, panne de persistance, DTO invalide, tiers placé artificiellement dans une room, doublon sans diffusion, quota, révocation pendant envoi, expiration et publication après un commit REST simulé.

Résultats : npm run test:realtime réussit avec 18 tests ; ESLint réussit sur le module, ses tests et la configuration dédiée ; cohérence package.json/package-lock.json, préservation des versions préexistantes, encodage, espaces finaux et 35 liens documentaires locaux vérifiés. Le typecheck global ne passe pas dans cet environnement : des dépendances déjà déclarées du backend actualisé sont indisponibles (jose, express-rate-limit et @seriousme/openapi-schema-validator, avec erreurs de types liées). Aucune erreur signalée ne cible le module de transport ou ses tests. La suite backend complète avec PostgreSQL n'a pas été exécutée.

Références officielles consultées : [initialisation](https://socket.io/docs/v4/server-initialization/), [middlewares](https://socket.io/docs/v4/middlewares/) et [API serveur](https://socket.io/docs/v4/server-api/).
