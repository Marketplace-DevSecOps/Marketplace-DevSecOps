# Contrat final de messagerie mobile / Web

Relevé du 1er décembre 2026. Référence serveur consultée : `develop` à `24a1a3f730ad46fc396a7e5d54da95096ba04225`. Le transport `backend/src/modules/realtime/messaging.socket.ts` est identique à celui du dossier local ; les services de messagerie partagés sont présents. Ce document décrit le code observé et remplace les propositions contradictoires des premiers relevés d'Anas. Une fonctionnalité documentée n'est pas, à elle seule, une preuve d'exécution sur Web ou mobile natif.

## Connexion et session

Socket.IO 4.x, namespace `/`, chemin `/socket.io`, sur l'origine de l'API. Une URL REST terminée par `/api/v1` ne doit pas être utilisée comme namespace Socket.IO. HTTPS/WSS en environnement cible ; aucune désactivation TLS.

```ts
io(apiOrigin, {
  path: '/socket.io',
  auth: { accessToken },
  autoConnect: false,
  forceNew: true,
  multiplex: false,
  reconnection: false,
  retries: 0,
  withCredentials: false,
  timeout: 10000,
});
```

Cet exemple suit la stratégie mobile actuelle : un gestionnaire applicatif pilote la connexion, les délais et les reprises. `retries: 0` empêche une retransmission implicite de mutation ; une tentative explicite garde sa même clé logique. Vérifier `socket.connected` avant tout envoi : Socket.IO peut autrement mettre un événement en attente de reconnexion. Il n'existe pas de file privée persistante définie par ce contrat.

Le handshake contient strictement `{ accessToken }`. Le jeton ne passe ni dans la query de l'URL ni dans un header Authorization Socket.IO. Aucun champ `userId`, `senderId`, `room` ou `offset` n'y est ajouté. Le serveur dérive l'identité de la session et refuse les jetons absents, invalides, expirés ou révoqués. Une origine navigateur doit appartenir à `CORS_ORIGINS` ; l'absence d'Origin d'une application native est permise, sans dispenser de l'authentification.

Le Web obtient son jeton d'accès via `/api/v1/auth/login` avec une origine autorisée. Son renouvellement/déconnexion utilise `/auth/refresh` et `/auth/logout`, cookies et protection CSRF existants. Le mobile garde les variantes `/auth/mobile/*`. Les endpoints privés REST utilisent `Authorization: Bearer …` sur les deux clients. Ne pas recopier le stockage de renouvellement mobile dans le Web : le cookie HttpOnly et la protection CSRF restent le mécanisme serveur Web. Aucun accès JWT durable dans localStorage n'est requis par cette intégration.

Lors d'une rotation du jeton, fermer l'ancienne socket, ouvrir un nouveau handshake et redemander les rooms après validation de session. Modifier seulement `socket.auth` sur une socket déjà connectée ne renouvelle pas la session qui lui est liée côté serveur. À la déconnexion ou au changement de compte : fermer, retirer les listeners, annuler/invalider les lectures et effacer messages, brouillons et clés d'envois privés du compte précédent. Toute réponse ancienne doit porter une génération de session désormais invalide.

## Événements et accusés

Chaque émission cliente comporte exactement un payload et un callback d'accusé. Les payloads sont stricts : les champs supplémentaires sont rejetés. Les rooms sont calculées exclusivement côté serveur.

| Événement | Sens et payload | Accusé de succès |
|---|---|---|
| `conversation:join` | Client → serveur, `{ conversationId }` | `{ ok: true, data: { conversationId, lastMessageSeq } }` |
| `conversation:leave` | Client → serveur, `{ conversationId }` | `{ ok: true, data: { conversationId } }` |
| `message:send` | Client → serveur, `{ conversationId, clientMessageId, body }` | `{ ok: true, data: MessageDto }` |
| `message:created` | Serveur → tous les clients autorisés de la room, y compris ceux de l'expéditeur ; payload direct `MessageDto` | Aucun accusé de lecture/livraison destinataire |

Le serveur revérifie la session et la participation sur les opérations, après join, et pour chaque destinataire avant diffusion. Une room rejointe n'est pas une autorisation permanente. Le nom interne de room ne constitue pas un champ du protocole. Le serveur peut autoriser plusieurs rooms par socket ; le mobile actuel suit une conversation active et sérialise leave/join lors de la navigation. Un autre onglet/appareil conserve son abonnement propre.

La confirmation et la diffusion suivent la persistance réussie par le même service métier que REST. Leur ordre d'arrivée côté client n'est pas une règle métier : accepter événement avant accusé, accusé avant événement et chevauchement avec REST. Un timeout d'accusé ne prouve pas un échec de persistance. Une publication peut être manquée lors d'une coupure : la reprendre par REST. Le mobile indique « confirmé par le serveur », sans inventer « lu » ou une livraison au destinataire.

## Message canonique

```ts
type MessageDto = {
  id: string;              // UUID v4 attribué par le serveur
  conversationId: string;  // UUID v4
  senderId: string;        // identité dérivée de la session
  clientMessageId: string; // UUID v4 de l'envoi logique
  body: string;           // texte normalisé, jamais du HTML à exécuter
  seq: number;            // entier 1..2147483647, propre à la conversation
  createdAt: string;      // date serveur UTC, ISO avec millisecondes
};
```

Les identifiants émis par le serveur sont normalisés en minuscules. Générer le clientMessageId une seule fois, en UUID v4 minuscule, pour chaque envoi logique. Réutiliser cette clé sur une reprise du même texte/conversation. La contrainte serveur est `(senderId, clientMessageId)` : même clé, même conversation et même texte normalisé retrouvent le même message ; un texte ou une conversation différents donnent `CONFLICT`. Le rejeu ne crée ni nouvelle ligne, ni nouveau numéro, ni nouvelle diffusion. Deux comptes peuvent employer une même clé sans partager l'identité de leur message.

Normalisation : CRLF et CR deviennent LF, puis suppression des espaces de début/fin par `trim()`. De 1 à 2 000 points de code après normalisation ; U+0000 et les surrogates UTF-16 isolés sont refusés dans le serveur publié. Les emoji complets restent valides. Aucune normalisation Unicode NFC, traduction ou échappement HTML du contenu métier n'est appliqué. Comparer les contenus confirmés après la normalisation convenue, sans les transformer en HTML. React/RN doivent rendre ce texte comme contenu textuel.

Fusionner par identifiant serveur, par numéro et par `(senderId, clientMessageId)`. Toutes les autres données canoniques doivent correspondre ; une identité ou un numéro réutilisé avec un autre contenu est une réponse invalide. Trier les messages confirmés par `seq`, jamais par heure locale ou ordre d'arrivée. Un message optimiste ne reçoit pas un faux numéro serveur.

## REST, pagination et reprise

| Route sous `/api/v1` | Entrée | Résultat |
|---|---|---|
| `POST /conversations` | `{ productId }`, sans vendeur ni participants | `201` créée, `200` retrouvée ; ConversationDto |
| `GET /conversations` | `limit`, puis `cursor` opaque | `{ items: ConversationDto[], nextCursor }`, compte courant uniquement |
| `GET /conversations/:id/messages` | `afterSeq` OU `cursor`, et `limit` | `200`, `{ items: MessageDto[], nextCursor }`, ordre `seq ASC` |
| `POST /conversations/:id/messages` | `{ clientMessageId, body }` | `201` créé, `200` rejeu idempotent ; MessageDto direct |

ConversationDto contient `id`, `productId`, `buyer`, `seller`, `lastMessageSeq`, `lastMessage`, `createdAt`, `updatedAt`. `buyer` et `seller` exposent seulement `id`/`displayName`. `lastMessage` vaut null si le numéro est zéro, sinon correspond au dernier numéro de cette conversation. Le format provisoire `role/counterpart`, un tableau libre `participants` ou un message sous `{ message: … }` ne sont pas le contrat actuel.

Les réponses privées portent `Cache-Control: no-store`. Pagination : défaut 20, maximum 100 ; curseur opaque de 512 caractères maximum, à ne pas décoder/fabriquer côté client. Chaque page conserve les vérifications d'autorisation. Un curseur n'est pas une permission.

Reprise après coupure :

1. Valider/renouveler la session, sans boucle après un refus d'authentification ; ouvrir la nouvelle connexion.
2. Réémettre `conversation:join`. Retenir `lastMessageSeq` comme minimum connu à rattraper ; ce numéro n'est pas le curseur local.
3. Envoyer `GET …/messages?afterSeq=N`, où N est le **dernier numéro contigu confirmé**, ou 0 si aucune progression contiguë n'est disponible.
4. Si nextCursor existe, suivre les pages avec `cursor` uniquement, sans ajouter afterSeq. Fusionner simultanément les événements et les réponses.
5. Vérifier la continuité jusqu'à rattrapage. Un événement 8 reçu alors que 6 manque n'avance pas le curseur au-delà de 5. Ne pas déclarer l'historique synchronisé avant le join autorisé et ce rattrapage.

Le mobile borne une passe à 100 pages, puis offre une reprise explicite depuis la progression confirmée. La reconnexion réseau mobile utilise un budget de trois tentatives automatiques, une attente exponentielle bornée et un aléa ; les refus d'authentification coupent la boucle. Les délais serveur 429 priment. Les nouveaux envois ne sont pas automatiquement rejoués ; un envoi incertain retrouve sa clé logique et peut déjà être réconcilié par l'historique.

## Erreurs et limites réellement configurées

Accusé d'échec : `{ ok: false, error: { code, message, correlationId }, retryAfterSeconds? }`. `retryAfterSeconds` est un entier positif à la racine, présent pour les quotas concernés. Erreur de handshake : `connect_error.data = { error: { code, message, correlationId } }`, sans enveloppe ok. REST : `{ error: { code, message, correlationId, details? } }`, avec le statut HTTP et le header Retry-After pour le quota d'envoi. Ne pas dépendre du texte anglais de message ; normaliser par code et afficher une formulation accessible.

| Code utile | HTTP équivalent | Traitement |
|---|---|---|
| `VALIDATION_ERROR`, `BAD_REQUEST` | 400 | Corriger l'entrée, pas de rejeu inchangé automatique |
| `UNAUTHORIZED`, `INVALID_CREDENTIALS` | 401 | Refuser/terminer la session concernée ; pas de reconnexion en boucle |
| `FORBIDDEN`, `CORS_FORBIDDEN` | 403 | Refus, pas de contournement par une autre room/origine |
| `NOT_FOUND` | 404 | Conversation absente ou compte tiers, même réponse neutre |
| `CONFLICT` | 409 | Clé logique déjà liée à un autre texte/conversation, ou limite séquentielle |
| `PAYLOAD_TOO_LARGE` | 413 | Réduire l'enveloppe ; une limite transport peut aussi fermer la connexion |
| `RATE_LIMITED` | 429 | Attendre le délai indiqué, reprise explicite |
| `INTERNAL_ERROR`, `SERVICE_UNAVAILABLE` | 500/503 | Résultat potentiellement incertain ; conserver la clé logique pour une reprise admissible |

Le catalogue complet inclut aussi `MALFORMED_JSON` et `UNSUPPORTED_MEDIA_TYPE`. Les erreurs purement locales de timeout, annulation et réseau ne sont pas des codes émis par le serveur. Un paquet Engine.IO rejeté peut ne fournir aucun accusé métier.

Valeurs observées : 2 000 points de code, enveloppe JSON d'envoi 8 192 octets UTF-8, maxHttpBufferSize Socket.IO 8 192, 30 tentatives par utilisateur/minute et 40 par conversation/minute (REST et socket partagent le compteur, rejeux compris). File limitée à 16 handlers et 32 rooms métier par socket ; ces protections supplémentaires renvoient une attente d'une seconde lorsqu'un accusé est possible. Les limites ne sont pas déduites des objectifs initiaux du cahier des charges. Une enveloppe proche de la taille maximale reste soumise au cadrage du transport.

Les compteurs et l'adaptateur de rooms observés sont en mémoire par processus. Les essais multi-clients d'une instance ne prouvent ni une diffusion ni une révocation distribuées entre plusieurs serveurs.

## Références et vérification

Code : [transport serveur](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/24a1a3f730ad46fc396a7e5d54da95096ba04225/backend/src/modules/realtime/messaging.socket.ts), services messages/conversations et variantes d'authentification de cette même révision ; consommateurs mobiles `services/realtime/protocol.ts`, `realtimeManager.ts` et `features/messages/conversationController.ts`.

Les [vecteurs JSON fictifs](../../backend/tests/fixtures/messaging-wire.json) sont testés par le mobile ; ils servent d'exemples, pas de preuve serveur. Les [scénarios d'interopérabilité et travaux Web attendus](interoperabilite-mobile-web.md) précisent ce qui est exécuté et ce qui manque. La documentation officielle Socket.IO confirme [les limites de livraison et le besoin de reprise applicative](https://socket.io/docs/v4/delivery-guarantees/), [les options de client](https://socket.io/docs/v4/client-options/) et [les rooms gérées par le serveur](https://socket.io/docs/v4/rooms/). Notre protocole n'ajoute pas d'offset au handshake : la reprise passe par REST.
