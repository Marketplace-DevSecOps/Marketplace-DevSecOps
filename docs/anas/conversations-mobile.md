# Contact produit et conversations mobiles

Mise à jour à l'étape [Socket.IO mobile](socket-mobile.md) : le backend publié a évolué à develop 840f861. Les services de conversations/messages et le montage Socket.IO existent maintenant. Le DTO réel livré est buyer/seller/lastMessage, avec aperçu ; le mobile réel et mock utilisent désormais ce même schéma et vérifient participants/expéditeur avant affichage. Le format role/counterpart précédent est refusé. Les constats de disponibilité et de format ci-dessous décrivent l'étape initiale à 40f10ef. Les tests mobiles restent en simulation, sans preuve d'exécution réelle de ces services dans cet environnement.

Étape du 30 novembre 2026. Changements limités au mobile et à sa documentation, sans dépendance supplémentaire. Le transport Socket.IO de l'étape précédente reste indépendant de ce parcours REST.

## Disponibilité et formats

Le code local et develop à `40f10ef674e7009626f5ec94335b2a07ecd07369` ont été vérifiés : les modules auth, users, categories et health existent, mais les services et routes conversations/messages manquent toujours. Les quatre opérations de messagerie restent `x-status: not-implemented` dans [OpenAPI](../../backend/src/contracts/openapi.yaml). Aucun backend de remplacement n'est ajouté.

Le service réel accepte la forme Conversation publiée : `id`, `productId`, `role` (BUYER/SELLER), `counterpart`, `lastMessageSeq`, `createdAt`, `updatedAt`. Il ne contient pas de dernier message. La liste affiche donc « Aperçu non fourni par le serveur. », même si le compteur est positif. Aucun appel à un historique inexistant ne tente de fabriquer cet aperçu. Les champs supplémentaires sont refusés par le schéma strict.

Le mode mock reste explicitement visible et utilise les données fictives existantes. Son ancien format `buyer`/`seller`/`lastMessage` est accepté uniquement en simulation. Avant affichage, l'identité courante doit être participante, l'expéditeur du dernier message doit être un participant, et l'identifiant de conversation ainsi que le numéro de séquence doivent correspondre. L'aperçu est limité à 160 points de code et rendu comme texte brut. Sans message, il affiche « Aucun message. ».

Cette adaptation permet de consommer le DTO OpenAPI sans prétendre régler collectivement D-01/D-02 du [document pour Mohamed](integration-messagerie-backend-mohamed.md). Un aperçu réel nécessite un contrat serveur explicite et une réponse autorisée. Un contrôle de schéma client ne prouve pas l'autorisation serveur.

## Contacter depuis un produit

Le visiteur est dirigé vers la connexion avec une destination interne validée vers le produit. Après connexion, il revient au produit et confirme lui-même le contact ; aucun POST différé n'est déclenché automatiquement.

Pour une session validée, le bouton appelle uniquement `POST /conversations` avec `{ productId }`. Aucun vendeur, acheteur, participant ou expéditeur n'est fourni par l'interface. Le service rejette les champs supplémentaires avant l'appel réseau. Le serveur doit dériver les participants depuis la session et le produit.

Une réponse 200 (conversation retrouvée) ou 201 (créée) doit respecter le schéma, le produit demandé, le rôle acheteur et le vendeur public du produit. Son UUID validé ouvre `/conversations/[id]`. La distinction créée/retrouvée n'est pas inventée si le DTO ne l'expose pas. Aucun message n'est envoyé.

Le bouton est bloqué pendant l'opération, avec un verrou synchrone contre plusieurs appuis avant le prochain rendu. Le retour arrière depuis la conversation réactive l'action explicite sur le produit. Cela limite les créations concurrentes dans cette interface ; seule la transaction et la contrainte d'unicité côté serveur peuvent garantir une conversation unique entre plusieurs clients.

Le vendeur ne peut pas contacter sa propre annonce depuis ce bouton. Si l'état du produit change côté serveur, un 404 affiche « absent ou retiré », sans différencier les deux situations. Les 400/403 et autres erreurs normalisées restent des échecs. Un timeout, une panne réseau, une erreur 5xx ou une réponse invalide peut laisser le résultat indéterminé : l'écran propose de consulter les conversations avant une nouvelle tentative explicite. Aucun POST n'est rejoué automatiquement, y compris après renouvellement de session. Retry-After bloque les tentatives jusqu'à l'échéance, sans déclencher d'appel à son expiration.

## Liste du compte

La route privée monte une FlatList avec 20 éléments par page et le curseur opaque renvoyé par le service. Les cartes affichent le nom public du correspondant, le rôle relatif et l'aperçu permis par le format validé. Les états couvrent chargement initial, liste vide, page suivante, fin de liste, rafraîchissement et erreurs avec reprise explicite.

Les pages sont validées entièrement avant fusion ; une page malformée n'ajoute aucune de ses lignes. Les identifiants sont dédoublonnés, les requêtes de page concurrentes sont regroupées et les curseurs cycliques sont refusés. Une page sans nouvel identifiant suspend le chargement automatique ; l'action manuelle reste disponible. Une erreur de pagination conserve les lignes déjà valides et reprend explicitement le même curseur. Le rafraîchissement repart de la première page et invalide une pagination en cours. Un 401/403 masque les lignes privées.

Le contrôleur s'enregistre auprès de `registerPrivateCleanup`. La déconnexion ou le changement de compte vide immédiatement les éléments, erreurs et curseurs, annule les appels actifs et invalide leur génération. Les composants sont aussi liés à la génération de session et à l'identifiant utilisateur. Une réponse tardive, même issue d'un transport ignorant l'annulation, ne remplit pas le compte suivant et ne déclenche pas de navigation de contact.

Les gardes mobiles restent ergonomiques. Le serveur doit autoriser chaque liste, création, lecture et envoi, et ne retourner que les conversations accessibles à la session courante.

## Organisation

| Fichier | Rôle |
|---|---|
| `mobile/src/features/conversations/ContactSeller.tsx` | Contact explicite, verrou, annulation, contrôle de réponse et navigation. |
| `mobile/src/features/conversations/ConversationsList.tsx` | Liste privée virtualisée et états accessibles. |
| `mobile/src/features/conversations/conversationsController.ts` | Pagination, reprise, dédoublonnage et nettoyage par compte. |
| `mobile/src/features/conversations/conversationView.ts` | Adaptation du DTO publié et de l'ancien mock, aperçu contrôlé. |
| `mobile/src/services/conversations.ts` | Requêtes strictes, formats de réponse selon le mode, client Axios partagé. |

Le détail `/conversations/[id]` demeure un écran provisoire explicitement identifié. L'historique, la saisie, les envois et le client Socket.IO mobile ne font pas partie de cette étape et ne sont pas présentés comme fonctionnels.

## Vérifications et limites

Les tests ciblés couvrent visiteur, contact créé/retrouvé, appels répétés, propre annonce, produit retiré, refus, validation, réponse incohérente, résultat indéterminé, quota, liste vide, pagination, doublons, erreur et reprise, rafraîchissement, réponse malformée, aperçu autorisé, déconnexion et compte A remplacé par B avec réponse tardive. Un test consomme le service mock existant, et un adaptateur Axios simulé vérifie la forme du DTO OpenAPI ainsi que le corps strict du POST.

Vérifications exécutées depuis `mobile/` : `npm run typecheck` réussit ; `npm test` réussit avec 331 tests dans 25 suites, dont 31 nouveaux tests (11 contrôleur/contrat, 13 contact et 7 liste). `npm run export:web -- --max-workers 2` réussit avec 1008 modules et Expo en mode hors ligne. L'ancien test du propriétaire utilise maintenant un contexte de route, nécessaire au retour de focus du contact. Une exécution menée pendant la compilation Web a dépassé les 5 secondes d'un ancien test de navigation ; la suite complète exécutée seule réussit sans augmenter ce délai. Les contrôles UTF-8, espaces finaux et 90 liens locaux des fichiers concernés réussissent.

Aucun appel à une API de conversations réelle, essai sur appareil, test natif SecureStore ou preuve d'unicité/révocation serveur n'est attesté. Les parcours ont été validés uniquement en simulation tant que les routes nécessaires ne sont pas livrées.
