# Conversation et reprise fonctionnelle mobile

État du 30 novembre 2026. Écran reconstruit dans le projet Windows, à partir du socle publié 7b8ce87. Le travail Linux non publié n'est pas utilisé comme preuve. Le backend partagé de Mohamed est conservé : aucun service de persistance, modèle, route ou mécanisme d'authentification supplémentaire.

## Contrat utilisé

Sources exécutables relues : backend/src/modules/messages/messages.schemas.ts et messages.service.ts, backend/src/modules/realtime/messaging.socket.ts, services mobiles messages.ts et sessionController.ts. La branche develop relue pointe à c7c587b au début de cette étape.

- Historique GET /api/v1/conversations/:id/messages, séquences croissantes depuis 1, sans trou transactionnel. Première page de reprise avec afterSeq égal au dernier numéro contigu confirmé (0 au premier chargement), limit 20. Les pages suivantes contiennent seulement cursor et limit : jamais cursor et afterSeq ensemble.
- Autorisation vérifiée par le serveur à chaque page et opération. Le curseur opaque est lié à la conversation. Le client ne le fabrique pas et ne l'interprète pas.
- Entrée Socket.IO conversation:join avec conversationId seul. L'accusé contient conversationId et lastMessageSeq. Ce repère sert de cible minimale de rattrapage pour cette entrée ; il ne représente pas une autorisation permanente.
- message:send contient conversationId, clientMessageId et body. L'expéditeur provient de la session serveur. message:created et l'accusé réussi transportent le même MessageDto canonique, après persistance.
- L'identifiant logique UUID v4 reste identique lors d'une nouvelle tentative du même texte. Le serveur porte l'idempotence par expéditeur/clé, y compris entre transports. Rejouer un envoi existant ne garantit pas un nouvel événement : la réponse canonique suffit à le réconcilier.
- Texte normalisé CRLF/CR vers LF puis trim, 1 à 2 000 points de code, pas de NUL ni de surrogate isolé. L'enveloppe complète est limitée à 8 Kio. Aucun HTML exécuté et aucun statut lu inventé.

## Organisation et fonctionnement

mobile/src/features/messages/Conversation.tsx présente une FlatList, les états de récupération, un champ accessible, le brouillon, les erreurs et les nouvelles tentatives explicites. Le clavier est pris en compte avec KeyboardAvoidingView. La saisie d'un nouveau brouillon reste possible pendant un envoi.

conversationController.ts gère l'historique, les séquences, la fusion et les envois. conversationRuntime.ts conserve les contrôleurs en mémoire par service de session/génération/conversation. La déconnexion ou le changement de compte les dispose, efface historiques, brouillons et envois, annule les opérations et neutralise les réponses tardives. Aucun historique, brouillon ou envoi privé n'est enregistré sur disque, dans AsyncStorage ou dans une file persistante hors ligne.

Le gestionnaire existant reste le propriétaire de la socket partagée. La connexion utilise auth.accessToken, sans jeton dans l'URL. Avant chaque nouvelle connexion, session.authorize valide la preuve ; une rotation ferme l'ancienne connexion. Une nouvelle connexion exige un nouvel accusé join avant de déclencher la reprise associée. Les refus d'authentification ferment la session sans boucle de renouvellement ; les refus de participation effacent les données visibles de cette conversation.

Les trois tentatives automatiques de connexion par budget comprennent la tentative initiale. Les deux attentes ont des bornes de 500–1 000 ms puis 1 000–2 000 ms, avec aléa indépendant. La formule exponentielle possède aussi un plafond de 30 secondes avant aléa. Une connexion brièvement réussie ne remet pas ce budget à zéro. Une rotation, un retour au premier plan ou une action explicite ouvre un nouveau budget. Les quotas normalisés attendent une action explicite après le délai serveur. Les mutations ne sont pas réémises automatiquement.

À chaque join autorisé, reprise REST depuis le préfixe contigu en mémoire. Les événements sont écoutés avant le join, y compris pendant l'attente de son accusé, puis fusionnés avec les pages. La clé d'affichage combine expéditeur et clientMessageId ; les identifiants serveur, séquences et identifiants logiques sont contrôlés pour refuser les contradictions. Les lignes confirmées suivent seq ; les lignes sans preuve restent en attente ou en échec, sans numéro/date serveur fabriqués.

Exemple : si 1 et 4 sont connus, le repère reste 1. La reprise demande afterSeq=1 et doit obtenir 2 puis 3 avant de faire avancer le préfixe à 4. Une page reçue contenant directement 3 après 1 est refusée. Le curseur de reprise n'est jamais le maximum des événements reçus.

Une passe suit les curseurs jusqu'à nextCursor=null, avec détection des curseurs répétés. La synchronisation n'est annoncée qu'après la fin des pages, l'atteinte de la cible join et l'absence de trou parmi les messages connus. Un trou constaté par événement ou accusé déclenche une récupération REST lorsque la conversation est rejointe. Chaque passe est limitée à 100 pages pour éviter une boucle incontrôlée : l'erreur propose une reprise explicite depuis le préfixe confirmé, sans perdre les pages valides. Le chargement initial consomme aussi des pages REST ; il ne simule pas une pagination arrière non prévue par le contrat.

Le drapeau historySynchronized du transport reste false : le transport seul ne prouve rien sur l'historique. Le contrôleur expose son propre état synchronized, propre à cette conversation et à ce join. En mode mock REST, l'écran affiche explicitement la simulation et n'annonce pas une socket ou une reprise réelle validée.

Un envoi choisit un transport une seule fois : socket si elle est connectée et la conversation rejointe, sinon REST. Un timeout ou une coupure ne déclenche pas de repli silencieux sur l'autre transport. La nouvelle tentative explicite réutilise la clé et le texte ; un événement, une page ou un accusé tardif peut entre-temps prouver la persistance et supprimer l'échec. L'adaptateur Socket.IO refuse les émissions déconnectées pour éviter son tampon implicite.

## Dépendance

Seul expo-crypto est ajouté avec npm et le lockfile mobile. La [documentation officielle Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/crypto/) et le catalogue bundledNativeModules du SDK installé ont été consultés avant l'installation par expo install. La plage ~58.0.8 choisie par Expo est conservée dans package.json ; le lockfile fixe la version réellement installée. randomUUID fournit les clés logiques ; les tests d'écran remplacent explicitement ce module natif par un générateur fictif déterministe.

## Vérification Windows et limites

Commandes exécutées dans cet environnement Windows :

| Commande | Résultat |
|---|---|
| npm --prefix mobile run typecheck | Réussi, aucune erreur TypeScript. |
| npm --prefix mobile test | 398 tests réussis, 30 suites ; 100,605 secondes. |
| npm --prefix mobile run export:web | Réussi, Metro compile 1 053 modules et produit dist. |
| npm --prefix backend run test:realtime | 18 tests réussis, services/authentification doublés, transport Socket.IO local réel. |
| git diff --check | Réussi. |

expo-crypto est résolu en 58.0.9 dans le lockfile, sans changement des versions préexistantes.

Les tests mobiles comparent le tableau complet des messages canoniques (identifiants, corps, expéditeur, clés, numéros et dates) au jeu serveur autorisé simulé. Ils couvrent coupure avant envoi, après persistance et avant accusé, renvoi identique d'un envoi incertain, événement manqué, événements pendant pagination, doublons, deux ordres accusé/événement, délai, refus, quota, page invalide, trou, conflit, curseur cyclique, erreur en cours de pagination, anciennes pages après nouveau join, perte de droits et compte A vers B. Les tests d'interaction vérifient états, saisie invalide, double appui, nouveau brouillon pendant soumission, reprise et effacement des données.

Les tests serveur test:realtime ouvrent de vraies connexions Socket.IO locales avec services et authentification doublés. Ils ne prouvent ni l'application des migrations, ni les transactions PostgreSQL, ni une révocation sur le serveur déployé. Les comparaisons mobiles utilisent un serveur simulé ; aucune validation complète mobile → API réelle → PostgreSQL, aucun appareil et aucun émulateur ne sont revendiqués. L'export Web vérifie la compilation, pas SecureStore ou l'authentification native.

## Essai réel restant à effectuer avec l'équipe

Utiliser une base de test isolée et des comptes fictifs A/B/C. Ouvrir une conversation A/B, alimenter plusieurs pages puis couper le réseau aux trois points autour de l'envoi/persistance/accusé. Pendant la coupure, envoyer depuis l'autre participant. Rétablir la connexion et vérifier un nouveau join autorisé, afterSeq contigu puis les curseurs exclusifs. Comparer chaque MessageDto final à l'historique REST autorisé, sans doublon. Rejouer la même clé après perte d'accusé ; vérifier le même id/seq/date. Refuser C et vérifier l'absence de diffusion. Révoquer la session ouverte et vérifier arrêt du transport et effacement privé. Les gardes de navigation restent ergonomiques : l'autorisation serveur est indispensable.
