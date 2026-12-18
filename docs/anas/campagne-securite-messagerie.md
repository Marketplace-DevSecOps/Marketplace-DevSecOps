# Campagne de sécurité ciblée de la messagerie

État constaté le 30 novembre 2026. Périmètre : mobile et transport Socket.IO d'Anas, intégrés aux services existants de Mohamed. Aucun second backend, stockage ou mécanisme d'authentification n'est ajouté.

## Bilan attesté

La campagne serveur a été exécutée par Anas depuis son terminal Windows habituel : **19 cas réussis, 0 échec, 0 en attente**, couvrant les 16 références SEC-MSG-01 à SEC-MSG-16. Le [rapport serveur expurgé](preuves/securite-messagerie-serveur.json) indique status=passed, serverExecuted=true et PostgreSQL **16.16**. Les services REST, Socket.IO, JWT, sessions, quotas et transactions sont ceux du backend partagé, sans doubles de services dans cette campagne.

Exécution du 30 novembre 2026 à 21:21:13 au 30 novembre 2026 à 21:34:21, heure du Maroc. Le rapport confirme aussi la construction de l'image partagée, le typage backend et le lint ciblé réussis. Les six empreintes SHA-256 du rapport ont été comparées aux fichiers actuels du dépôt : elles correspondent toutes. Le conteneur de base, le réseau et l'image temporaires ont été supprimés avec succès. Aucun résultat CI ou essai sur appareil n'est déduit de cette exécution locale.

Les premiers essais depuis Codex étaient bloqués par les permissions Docker et par l'accès à une instance PostgreSQL native temporaire. Ils ne sont pas comptés comme tests serveur. L'exécution dans le terminal habituel a levé ce blocage pour la campagne Docker, sur PostgreSQL 16 comme prévu par le projet, sans utiliser le service existant sur 5432.

La suite du composant transport reste distincte : **24 tests réussis**, avec des doubles explicites pour authentification, sessions, persistance et quotas. Les [preuves du composant](preuves/securite-messagerie-transport.json) conservent serverSecurityValidated=false. Ces 24 succès ne sont pas ajoutés aux 19 cas du serveur pour annoncer 43 validations réelles.

Les vérifications Docker sont indépendantes des node_modules de l'hôte. La tentative initiale de réinstallation locale avait échoué avec EPERM ; les contrôles initiaux du composant avaient donc été réalisés dans une copie temporaire avec le même lockfile et des sources comparées octet par octet. Aucune dépendance ni version n'a été ajoutée par cette campagne.

## Comptes et environnement de la campagne serveur

backend/tests/security/messaging-campaign.test.ts crée exclusivement trois comptes fictifs par scénario via les vraies routes d'inscription et de connexion : A vendeur, B acheteur et C tiers. A et B sont participants à la conversation créée via le produit ; C n'en est pas membre. Les historiques et contenus sont fictifs. Les services métier, JWT, sessions, transactions et quotas du serveur ne sont pas remplacés par des mocks dans ce fichier.

Le lanceur backend/scripts/run-messaging-security.ts construit le Dockerfile partagé, crée un réseau privé et une base PostgreSQL 16 jetable. Aucun port de base n'est publié, aucune base existante n'est réinitialisée et aucun service de développement n'est démarré. Le nom de base contient test ; le garde de base existant reste actif. Les ressources portent un suffixe propre à l'exécution et le nettoyage ne cible que ces noms. Le mot de passe aléatoire de cette base n'est pas imprimé.

La révocation testée concerne la session/famille de jetons visée, pas toutes les connexions indépendantes du même compte. Les tests ne confondent pas une socket rejoignant une room avec une autorisation permanente.

## Matrice des 19 cas serveur, 16 références

Toutes les références ci-dessous ont réussi contre le backend et PostgreSQL réels dans le test isolé. SEC-MSG-06 couvre deux variantes et SEC-MSG-16 en couvre trois, soit 19 cas au total. Les contrôles vérifiés et leurs statuts individuels sont conservés dans le rapport JSON courant.

| Référence | Action et contrôle vérifiés |
|---|---|
| SEC-MSG-01 | Lecture de la liste et du dernier aperçu par A/B ; liste vide pour C ; no-store et aucun contenu tiers. Il n'existe pas de GET conversation détaillée à inventer : lecture via liste/DTO et historique. |
| SEC-MSG-02 | Historique de C, curseur emprunté et POST REST interdits : 404 neutre, équivalent à une conversation absente, aucune écriture. |
| SEC-MSG-03 | sellerId, buyerId ou participants falsifiés dans la création : 400 ; seuls les deux participants dérivés du produit et de la session existent. |
| SEC-MSG-04 | C ne rejoint pas la room et n'envoie pas en socket ; nom de room arbitraire et senderId falsifié REST/socket refusés ; aucune ligne. |
| SEC-MSG-05 | Envois REST puis Socket.IO persistés avec expéditeur de session et séquences 1/2 ; diffusion à B, jamais à C. Identifiants comparés aux lignes PostgreSQL. |
| SEC-MSG-06, deux variantes | Premier envoi REST ou socket ; même clé et même texte renvoient exactement le canonique sur les deux transports, sans rediffusion ; autre texte refusé avec 409/CONFLICT, sans contenu dans l'erreur. |
| SEC-MSG-07 | Jeton absent ou réellement expiré et signé : 401 REST, handshake UNAUTHORIZED ; aucune écriture. |
| SEC-MSG-08 | Socket B rejointe avant logout réel ; révocation, déconnexion, REST et nouveau handshake refusés. Des envois REST et socket de A continuent à arriver à A mais jamais à B révoqué. Journaux sans texte ni jetons. |
| SEC-MSG-09 | Révocation directe de session en PostgreSQL sans notification locale : le prochain broadcast ne doit rien livrer à B déjà dans la room ; historique B refusé. |
| SEC-MSG-10 | Retrait en base du participant B après join : plus de diffusion, historique/envoi REST et join/send socket refusés ; liste vide. |
| SEC-MSG-11 | Expiration après ouverture de socket, avec vrai jeton signé à échéance proche : plus de diffusion dans l'ancienne room et REST refusé après échéance. Pas de faux service JWT. |
| SEC-MSG-12 | 2 000 points de code Unicode acceptés sur les deux transports ; 2 001 refusés ; seules les deux lignes autorisées existent. |
| SEC-MSG-13 | Texte valide en longueur mais JSON dépassant 8 Kio : 413 REST et rejet/déconnexion socket, aucune ligne. |
| SEC-MSG-14 | 15 envois REST + 15 socket du même compte ; 31e refusé sur les deux transports, délai de reprise présent, 30 lignes seulement. |
| SEC-MSG-15 | 20 REST de A + 20 socket de B ; 41e refusé sur les deux transports, 40 lignes seulement ; aucun quota réduit pour le test. |
| SEC-MSG-16, trois variantes | NUL, surrogate haut isolé, surrogate bas isolé : refus socket VALIDATION_ERROR avant persistance et aucune diffusion. |

Les tests existants conversations-bola, messages-bola, realtime-auth, messages-send, messages-history et messaging-logs restent disponibles. Leur présence dans le dépôt n'est pas une preuve d'exécution durant cette campagne. Le lanceur ciblé exécute le nouveau fichier sans élargir les quotas ni contourner les autorisations.

## Propositions du cahier et configuration réelle

| Sujet | Cahier prévisionnel | Code réellement présent | Validation runtime actuelle |
|---|---|---|---|
| Longueur | 2 000 caractères proposés | 1..2 000 points de code après CRLF/CR vers LF et trim ; entrée brute limitée à 8 000 unités UTF-16. messages.schemas.ts et messaging.socket.ts. | SEC-MSG-12 réussi sur REST et socket : bornes 2 000/2 001 vérifiées. |
| Enveloppe | 8 Kio proposés | 8 192 octets sérialisés ; maxHttpBufferSize=8192 côté Socket.IO. Un dépassement de frame peut fermer le transport avant accusé. | SEC-MSG-13 réussi : rejet REST et socket avant persistance. |
| Quota utilisateur | 30/min proposés | MESSAGES_PER_USER_PER_MINUTE=30 ; fenêtre glissante 60 000 ms ; replays inclus. | SEC-MSG-14 réussi : 15 REST + 15 socket, puis refus du 31e. |
| Quota conversation | Budget à convenir | MESSAGES_PER_CONVERSATION_PER_MINUTE=40 pour les deux participants ensemble, commun REST/socket. | SEC-MSG-15 réussi : 20 REST de A + 20 socket de B, puis refus du 41e. |
| Reprise quota | Délai indiqué par serveur | Retry-After REST ; retryAfterSeconds entier positif socket. | SEC-MSG-14 réussi : Retry-After REST et retryAfterSeconds socket présents ; délai socket entre 1 et 60 secondes. |
| Durée accès/refresh | Cibles 10 min / 7 jours | ACCESS_TOKEN_TTL_SECONDS=600 et REFRESH_TOKEN_TTL_MS=7 jours. | Expiration de jetons signés et révocation validées en SEC-MSG-07 à 11. Durées nominales complètes et rotation sur sept jours non testées par cette campagne. |
| Revalidation socket | Session et participation nécessaires | À chaque opération et avant chaque destinataire de diffusion ; notification de révocation dans le processus ; contrôle périodique toutes les 1 000 ms. | SEC-MSG-08 à 11 réussis : aucune diffusion après révocation, retrait de participation ou expiration, même après join. |
| Garde mémoire transport | Pas une garantie prévue du cahier | 16 handlers en attente au maximum par socket, 32 rooms de conversation, hors room interne de la socket. | Constat de code, pas une preuve de charge. |
| JSON REST global | Limite distincte des messages | BODY_LIMIT par défaut 64kb ; limite métier 8 Kio plus restrictive pour l'envoi. | Constat de configuration ; pas d'essai de charge. |

Les quotas et notifications de session sont en mémoire par processus. Les garanties d'une instance ne sont pas une validation d'un déploiement distribué.

## Défaut corrigé dans la partie d'Anas

La validation d'entrée Socket.IO laissait passer NUL et les surrogates isolés vers le port de persistance. Un test du composant doit pouvoir les refuser avant cet appel. Avant correction, les trois nouveaux tests échouaient : 21 réussites / 3 échecs. La réponse INTERNAL_ERROR observée provenait du canonique incompatible renvoyé par le double ; elle ne décrit pas un résultat du serveur réel.

messaging.socket.ts refuse maintenant ces textes avec VALIDATION_ERROR avant persistance et vérifie aussi la forme textuelle des DTO canoniques. Les paires Unicode valides restent acceptées ; les règles de normalisation et longueur restent cohérentes avec le mobile. Après correction : 24 réussites / 0 échec dans la suite du composant. SEC-MSG-16 confirme aussi les trois refus sans écriture ni diffusion avec la persistance réelle. Aucun service de Mohamed, schéma SQL ou mécanisme d'authentification n'est réécrit.

Trois autres nouveaux tests du composant vérifient le retrait de la room et l'absence de diffusion après invalidation d'une session sans notification, retrait de participation et expiration avant broadcast. Ils restent explicitement des preuves du composant avec doubles. La vérification PostgreSQL correspondante est maintenant attestée séparément par SEC-MSG-09 à 11.

## Points à traiter avec Mohamed et l'équipe

| Point | Constat exact et propriétaire | Acceptation attendue |
|---|---|---|
| M-SEC-01 — Alignement Unicode REST | Le schéma REST refuse déjà NUL, mais ne refuse pas explicitement les surrogates isolés. Mobile et Socket.IO les refusent. Constat de code, comportement REST réel non testé ici. La validation partagée appartient à Mohamed. | Tester les deux surrogates via REST sur PostgreSQL ; obtenir 400 VALIDATION_ERROR sans substitution silencieuse ni ligne, puis conserver la même règle sur les transports. Aucun 500 réel n'est affirmé. |
| M-SEC-02 — Preuve serveur obtenue | Résolu par l’exécution du lanceur depuis le terminal habituel : 19 cas réussis avec PostgreSQL 16.16 et empreintes vérifiées. Aucun défaut serveur supplémentaire confirmé par ces cas. | Conserver le rapport expurgé et rejouer la campagne après évolution du serveur. |
| M-SEC-03 — Plusieurs instances | Quotas et SessionEvents sont locaux au processus. Une room est néanmoins recontrôlée avant diffusion par le code actuel. | Avant de revendiquer plusieurs instances, vérifier le stockage partagé des quotas et la propagation de révocation avec Mohamed/Abdelilah, puis rejouer les scénarios entre instances. Cette campagne ne les valide pas. |

## Exécution et preuves

Depuis un terminal Windows habituel, à la racine du dépôt, avec Docker Desktop accessible et Node 24 :

~~~powershell
node --import ./backend/node_modules/tsx/dist/loader.mjs backend/scripts/run-messaging-security.ts
~~~

La commande construit le backend partagé, vérifie types et lint ciblé, lance les 19 cas contre sa base isolée, nettoie ses conteneur/réseau/image et écrit docs/anas/preuves/securite-messagerie-serveur.json. Le JSON contient uniquement références de cas, statuts, durées, versions et empreintes des sources. Les identifiants de compte, jetons, mots de passe, contenus, sorties de commandes et détails bruts des assertions en sont exclus. Le rapport Vitest brut est temporaire puis supprimé. Un échec de prérequis donne BLOCKED et un code de sortie non nul ; il ne devient jamais PASSED.

Les preuves du composant sont séparées dans securite-messagerie-transport.json. Ne pas additionner ses 24 succès aux cas serveur pour annoncer 43 tests de sécurité réelle. Aucun essai sur appareil, aucun test de déploiement, aucune validation multi-instance ou résultat CI n'est ajouté par ce relevé.
