# Interopérabilité mobile / Web — relevé du 1er décembre 2026

Actualisation du 18 décembre 2026 : [corrections, contrôles relancés, état des essais réels et actions restantes](finalisation-mission.md). Le Web est désormais présent ; les constats historiques ci-dessous restent datés. Aucune validation native ou interopérabilité des interfaces n’est ajoutée sans preuve.


**L'interopérabilité réelle avec l'interface Web de Hanane n'est pas validée.** Aucune application Web, aucun package Vite/React Web autonome, composant de messagerie Web ou client Socket.IO Web n'a été trouvé dans le dossier local ni dans les arbres des branches publiées consultées. Le mobile Expo peut être exporté pour le Web ; cela ne constitue pas l'application de Hanane.

## Sources effectivement disponibles

| Source inspectée | Révision | Constat |
|---|---|---|
| `develop` | `24a1a3f730ad46fc396a7e5d54da95096ba04225` | backend, mobile et documentation ; pas d'application Web |
| `feat/ci_cd` | `c0e250e48b910f5bba87ed6b707ed99720538eb6` | backend, mobile et documentation ; pas d'application Web |
| `production`, `staging` | `774d52a1f5e04d737cc2657f5ca467107ac445d1` | backend et documentation ; pas d'application Web |
| Dossier Windows actuel | empreintes dans les preuves | backend partagé et mobile ; pas d'application Web |

Les quatre branches visibles ont été inspectées via GitHub ; leurs arbres récursifs n'étaient pas tronqués. Cela ne permet pas d'exclure du travail non publié ou un autre dépôt de Hanane. Son cahier `docs/responsibilities/Hannane_ELFADIL.md` décrit les responsabilités et des arborescences prévisionnelles ; ce n'est pas une implémentation.

Le transport serveur, le service messages, le service conversations et le parseur Socket.IO mobile sont compatibles au niveau du contrat examiné. Le serveur publié a notamment ajouté le refus des surrogates isolés en REST et des quotas supplémentaires hors messagerie ; il ne faut pas demander à Mohamed une correction de surrogate qu'il a déjà publiée. Le dossier Windows n'est pas une copie complète du dernier backend : les essais locaux sont liés aux empreintes des sources réellement utilisées, pas présentés comme une validation intégrale de `24a1a3f`.

## Livrables de cette étape

- [Contrat final des événements, accusés, erreurs et reprise](protocole-messagerie-final.md), fondé sur les fichiers exécutables, avec séparation des mécanismes d'authentification Web et mobile.
- [Vecteurs JSON fictifs](../../backend/tests/fixtures/messaging-wire.json), consommés par 20 nouveaux tests du parseur mobile : même DTO REST/événement/accusé, texte Unicode/CRLF, watermark de join, erreurs, refus des réponses incohérentes et exclusivité afterSeq/cursor.
- [Client de test minimal](../../backend/tests/helpers/interopClient.ts), sans interface ni stockage persistant. Il reçoit un transport Socket.IO et une fonction de lecture REST, suit une conversation, sérialise leave/join, compare les messages canoniques, conserve le numéro contigu et récupère les pages. `resume()` demande un nouveau join puis la reprise REST ; une simple socket reconnectée n'est pas présentée comme synchronisée. `send()` refuse l'envoi hors ligne, garde la clé fournie et ne rejoue rien automatiquement. `dispose()` efface la mémoire et retire ses listeners.
- [Dix tests du client minimal avec doubles explicites](../../backend/tests/realtime/interop-client.test.ts). Ils vérifient les deux ordres accusé/événement, doublons et conflits, plusieurs clients, navigation et join ancien acquitté tardivement, reprise avec trou et chevauchement, refus hors ligne, compte non autorisé et invalidation d'un ancien accusé après nettoyage.
- [Huit scénarios contre le backend réel](../../backend/tests/integration/messaging-interop.test.ts), avec services de Mohamed, sessions Web/mobile et PostgreSQL. Aucun service de persistance n'est remplacé dans cette suite. Son lanceur isolé et les limites d'exécution sont décrits ci-dessous.

Aucune application Web n'est créée ou réécrite. Le client minimal est un outil de test Node, pas un client navigateur prêt à livrer : son transport est injecté, la vérification de taille utilise Buffer, et les tests Node simulent le header Origin. Il ne valide ni le CORS d'un navigateur, ni les cookies navigateur, ni l'accessibilité ou le rendu de Hanane. Les services de session, schémas de base et règles d'autorisation de production restent inchangés. Aucune incompatibilité nécessitant une modification du code mobile ou du transport serveur d'Anas n'a été identifiée par les tests disponibles.

## Scénarios croisés exécutés avec les probes

A est acheteur, B vendeur et C tiers. Tous les comptes et textes sont fictifs. B ouvre une vraie session Web par `/auth/login` ; les opérations HTTP de renouvellement/déconnexion suivent Origin, cookies et CSRF existants. Les probes restent des clients de protocole Node : leurs noms mobile/Web dans les tests indiquent le type de session et le rôle attendu, pas l'exécution d'une interface Expo ou React Web.

| Cas | Déroulement contre le serveur réel | Assertions prévues |
|---|---|---|
| INT-MSG-01 | A envoie au vendeur B connecté avec une session Web | Même DTO sur accusé, événement B et REST ; normalisation CRLF/trim, accent, emoji et balises conservées comme texte |
| INT-MSG-02 | B répond par Socket.IO puis par REST | A et B retrouvent exactement les mêmes champs canoniques, expéditeur B dérivé de session |
| INT-MSG-03 | Deux clients A et deux clients B, envois simultanés | Quatre historiques identiques, numéros 1 puis 2, identifiants uniques, contenu identique à PostgreSQL |
| INT-MSG-04 | B quitte la première conversation et ouvre la seconde | leave avant join ; ancien historique effacé ; aucun événement de l'ancienne room dans la nouvelle vue |
| INT-MSG-05 | B coupe sa socket après le message 1 ; A envoie cinq messages ; B revient | Nouveau join autorisé ; afterSeq=1 puis deux pages par cursor sans afterSeq ; historique final égal aux données autorisées |
| INT-MSG-06 | Premier envoi persisté avec accusé volontairement ignoré, puis reprises socket/REST | Même clientMessageId et DTO, REST 200 sur rejeu, aucune ligne/diffusion supplémentaire ; autre contenu refusé en 409 |
| INT-MSG-07 | C tente liste, historique, envoi et join A-B | Liste vide, 404 neutre sur ressource privée, aucune diffusion à C |
| INT-MSG-08 | Déconnexion serveur Web de B, nettoyage puis passage à C | Ancienne socket déconnectée, messages/listeners de B effacés, refus pour C, absence de texte/jeton dans les logs |

La comparaison canonique porte sur `id`, `conversationId`, `senderId`, `clientMessageId`, `seq`, `body`, `createdAt`. `assertSame()` compare les DTO complets des probes à l'historique REST, puis identifiants, numéros, clés et contenus à PostgreSQL. Les instantanés ne contiennent que des messages confirmés ; un envoi optimiste ou un accusé absent n'est jamais transformé en confirmation fictive. Les tests unitaires du probe complètent la suite avec accusé avant événement, événement avant accusé et événements hors ordre ; le serveur peut privilégier un ordre de diffusion sans que ce soit un engagement d'ordre de réception.

## Exécution et preuves

Vérifications exécutées sous Windows : installation des dépendances déjà verrouillées du backend par `npm ci`, typage backend et mobile, lint ciblé, **34 tests dans la suite temps réel avec doubles** (24 du transport existant et 10 du probe) et **20 nouveaux tests de contrat mobile**, tous réussis. Les 447 tests de l'étape précédente ne sont pas recomptés comme une nouvelle campagne complète. Aucune nouvelle dépendance, changement de version ou de lockfile n'est introduit ici.

La dernière exécution réelle depuis le terminal de l'utilisateur réussit **les huit scénarios sur PostgreSQL 16.16 avec les fichiers finaux**, sans échec ni test en attente. Construction, typage, lint et nettoyage des ressources temporaires réussissent. Les **treize empreintes correspondent aux sources actuelles**, y compris le client de test corrigé pour l'ancien join acquitté tardivement. La [preuve finale](preuves/interoperabilite-serveur.json) atteste cette exécution.

La [première exécution](preuves/interoperabilite-serveur-premiere-execution.json) et l'[instantané exact du client alors testé](preuves/sources/interopClient-premiere-execution.ts.txt) restent conservés comme historique. La nouvelle preuve couvre désormais la version finale ; aucune relance supplémentaire n'est nécessaire pour ces huit scénarios. Ces résultats concernent des clients de protocole Node et le backend réel, sans interface Web de Hanane ni application Expo native exécutée.

L'exécution depuis l'environnement Codex reste bloquée au précontrôle Docker par l'accès au canal Windows du moteur. Aucun test PostgreSQL n'est déduit des tests avec doubles. Le lanceur s'exécute dans le terminal utilisateur ayant accès à Docker Desktop :

```powershell
# Depuis la racine MARKETPLACE DEVSECOPS
node --import ./backend/node_modules/tsx/dist/loader.mjs backend/scripts/run-messaging-interop.ts
```

Il construit le backend existant, vérifie types/lint, crée une base PostgreSQL 16 sur un réseau temporaire privé sans port hôte, exécute les huit scénarios et supprime uniquement ses propres ressources. Il n'utilise ni ne réinitialise une base existante. Les mots de passe de cette base sont aléatoires, transmis par environnement et exclus des preuves. La sortie brute des assertions est supprimée ; seuls états, durées, versions et empreintes sont conservés.

- [Preuve des vérifications disponibles](preuves/interop-mobile-web.json) : inspection des branches, tests simulés et limites.
- [Rapport du lanceur serveur](preuves/interoperabilite-serveur.json) : son état fait foi pour la campagne PostgreSQL ; `blocked` ou `failed` ne vaut jamais `passed`. Même `passed` garde `realWebUiValidated=false` et `nativeMobileValidated=false`.

Les empreintes lient un résultat aux fichiers utilisés. Une relance terminal peut remplacer le rapport serveur bloqué par un résultat réel ; vérifier la couverture des huit cas et les empreintes avant de modifier le bilan. La campagne A/B/C précédente est une autre preuve et ne doit pas être recyclée comme validation de cette suite.

## Liste précise à Hanane

Les modules ci-dessous désignent des responsabilités à intégrer dans son application, dont les chemins réels ne sont pas disponibles. Aucun fichier Web existant ne peut donc être cité comme corrigé.

| Point | Changement Web attendu | Vérification à fournir avec son application |
|---|---|---|
| H-01 — session | Réutiliser login Web, accès en mémoire, refresh/logout avec cookies/CSRF existants ; séparer génération de compte et identité de socket | B se connecte, restaure/renouvelle sa session puis se déconnecte ; aucune donnée B après C |
| H-02 — connexion | Socket.IO 4.x sur apiOrigin et `/socket.io`, jeton dans auth.accessToken seulement ; origine Web configurée côté serveur | Connexion navigateur réelle, origine autorisée/refusée, absence de jeton dans URL/logs |
| H-03 — abonnement | Envoyer strictement `{ conversationId }`, attendre le join et utiliser lastMessageSeq ; leave/join sérialisés et listeners nommés nettoyés | Changement rapide de conversation, retours, montage répété et second onglet indépendant |
| H-04 — DTO | Valider MessageDto direct et ConversationDto buyer/seller/lastMessage ; aucun champ room/expéditeur/participants arbitraire | Aucune attente d'enveloppe `message`, format role/counterpart ou accusé différent |
| H-05 — envoi | UUID v4 minuscule par envoi logique, texte normalisé, même clé pour reprise ; pas de buffer/retry implicite hors ligne | Accusé perdu, double appui, même contenu retrouvé et contenu différent refusé |
| H-06 — réconciliation | Fusionner événement, accusé et REST par identités canoniques ; trier seq ; refuser une identité incohérente | Les deux ordres d'arrivée donnent une seule ligne confirmée avec les sept mêmes champs que le mobile |
| H-07 — reprise | Session valide, nouveau join, afterSeq du dernier contigu, puis cursor seul jusqu'au rattrapage ; résultats liés au compte/conversation | Message manqué, événement 8 avant 6/7, pagination simultanée à un nouvel événement |
| H-08 — erreurs | Lire code/correlationId et retryAfterSeconds à la racine des échecs socket ; Retry-After en REST ; timeout distinct d'un refus | 401/403/404/409/429/5xx, attente affichée et reprise explicite ; arrêt des boucles après refus |
| H-09 — rendu et confidentialité | Rendre le corps en texte React, sans HTML interprété ; caches/brouillons privés en mémoire et nettoyage à la sortie | Texte `<b>…</b>` visible comme texte, compte C sans message A-B, clavier/accessibilité sur navigateur |

Hanane devra publier son code ou fournir son emplacement/version et une URL de test. Avec Mohamed : confirmer l'origine exacte à autoriser, le déploiement HTTPS et les garanties attendues si plusieurs instances de serveur existent. Aucun changement d'authentification ou de base n'est proposé pour pallier l'absence du Web.

## Condition de validation réelle

Rejouer les huit cas avec l'application Expo et l'application React Web publiées, au moins deux clients simultanés et les trois comptes fictifs. Relever les versions des deux clients et du serveur, plateforme/navigateur, connexions, reconnexion et changement de session. Comparer les sept champs confirmés et l'historique autorisé. Conserver seulement des preuves expurgées. Jusqu'à cette exécution, les tests de protocole, même contre une base réelle, attestent une compatibilité de contrat et non l'interopérabilité des deux interfaces.
