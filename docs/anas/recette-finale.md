# Recette finale de la partie Anas

Actualisation du 18 décembre 2026 : [corrections, contrôles relancés, état des essais réels et actions restantes](finalisation-mission.md). Le Web est désormais présent ; les constats historiques ci-dessous restent datés. Aucune validation native ou interopérabilité des interfaces n’est ajoutée sans preuve.


**État arrêté au 5 décembre 2026.** Cette recette confronte le [cahier individuel](../responsibilities/Anas_HALLOUMI.md) au code, aux tests et aux rapports actuellement présents. Elle ne coche un critère que lorsque la preuve correspondante existe. « Réalisé » décrit la présence du travail ; « partiel » indique qu'une partie seulement du critère est vérifiée ; « validé » signifie que le scénario nommé a été exécuté sur le système indiqué ; « bloqué » signifie qu'une dépendance manque.

## Périmètre et synthèse

| Domaine | Conclusion attestée |
|---|---|
| Mobile | Écrans, services et tests Expo présents. Types, parcours Jest DEMO-01 avec doubles et exports Android/Web réussis le 4 décembre. L'utilisateur confirme le 5 décembre que le parcours connexion → catalogue → produit → conversation → déconnexion/retour arrière fonctionne sur Android dans Expo Go en mode fictif. Pas de preuve pas-à-pas ou capture conservée. |
| A puis B | Le scénario de nettoyage et changement de compte est présent dans les tests mobiles simulés ; le parcours téléphone rapporté couvre une session fictive et une déconnexion. Aucun A puis B authentifié contre l'API réelle n'est attesté dans le rapport mobile. |
| C tiers | Rejet des accès du tiers couvert par 19 cas de sécurité avec les vrais services backend et PostgreSQL 16.16 isolé. Ce résultat valide le serveur, pas l'écran natif. |
| Idempotence et reprise | Tests mobiles avec doubles comparent la fusion à l'historique de leur faux serveur. Les tests du serveur réel vérifient les clés idempotentes, la reprise après coupure, les pages et l'absence de doublon dans les probes. Aucun appareil Expo ne participe à la campagne. |
| Révocation | Campagne réelle serveur : session révoquée et socket déjà dans une room, expiration et retrait des droits testés. Le jeton mobile stocké dans SecureStore sur l'appareil n'a pas été utilisé par cette campagne. |
| Web-mobile | 8/8 probes de protocole passent contre le backend réel et PostgreSQL ; le rapport marque `realWebUiValidated=false` et `nativeMobileValidated=false`. L'application Web de Hanane n'était pas dans le test. |
| Livraison | Pas d'APK/AAB propre, de build signé, de test iOS ou de contrôle SecureStore natif. Expo Go SDK 58.0.5 est installé et le testeur confirme le parcours fictif. |

Les preuves sont [campagne A/B/C](preuves/securite-messagerie-serveur.json), [interopérabilité protocolaire](preuves/interoperabilite-serveur.json), [tests automatisés mobile](preuves/demo-mobile-validation.json), [déclaration du test Android](preuves/demo-mobile-android-manuel.json) et [état des prérequis de démonstration](preuves/demo-mobile-preflight.json). Le rapport Android est explicitement une déclaration du testeur : l'environnement a confirmé ADB et Expo Go, mais n'a pas observé toutes ses interactions.

## Matrice MOB-01 à MOB-09

| Réf. / composants concernés | Scénario nominal | Scénario d'échec | Test exécuté et preuve | Statut | Limite ou action restante |
|---|---|---|---|---|---|
| MOB-01 Inscription — `AccountForm`, service auth, schémas Zod | Soumettre nom public, courriel, mot de passe et confirmation valides ; afficher la suite prévue par l'API. | Champs invalides, refus API/quota, double appui ; erreur accessible sans exposer le mot de passe. | `account-form.test.tsx`, tests de contrat d'auth et `demo-journey.test.tsx`; 30 tests Jest ciblés annoncés dans la preuve mobile, dont DEMO-01 porte surtout sur la connexion. | Partiel | Les tests de formulaire sont simulés ; aucun enregistrement réel mobile/API et aucune campagne de quota inscription rapportée ici. |
| MOB-02 Session — `SessionController`, `secureStorage`, `SessionProvider`, HTTP | Restaurer une session autorisée, renouveler avec concurrence regroupée, déconnecter et vider l'état privé. | Refresh expiré/révoqué, SecureStore inaccessible, compte A puis B, réponse retardée après logout. | `session-controller`, `session-integration`, `secure-storage`, `storage-deadline`, `authenticated-http`; DEMO-01 ferme session/données avec store double. Serveur réel : SEC-MSG-07/08/09/11 pour les jetons et révocations de sockets. | Partiel | Pas de SecureStore natif ni de connexion A→B sur le téléphone. Mohamed doit confirmer la révocation complète de la famille de session ; stockage natif, sauvegarde et relance restent ouverts. |
| MOB-03 Navigation — Expo Router, garde racine, validation de route/deeplink | Visiteur ouvre catalogue/produit ; session valide atteint profil/conversations ; destination interne revient après login. | Lien malformé/externe, session en restauration ou logout depuis un écran privé ne révèle pas l'ancienne vue. | `navigation-policy`, `navigation-flows`, `navigation`, `catalogue-navigation`, `realtime-navigation`, partie déconnexion de DEMO-01. Android manuel rapporté inclut le retour arrière après logout fictif. | Partiel | Pas de test instrumenté sur appareil ; protection d'interface seulement, le serveur reste l'autorité d'accès. |
| MOB-04 Catalogue — `CatalogueList`, contrôleur, hooks et services products/categories | Charger catalogue virtualisé, détails depuis une carte, rafraîchir et paginer. | Liste vide, page dupliquée ou malformée, erreur d'une page ou résultat ancien ne remplace pas la liste courante. | `catalogue-list`, `catalogue-controller`, `catalogue-navigation`, `api-services`; les écrans catalogue et produit sont traversés dans DEMO-01 simulé et le succès Android est rapporté par l'utilisateur. | Partiel | Pas de catalogue chargé depuis l'API réelle sur Android ; l'action d'accès produit du rapport mobile reste simulée. |
| MOB-05 Recherche/filtres — `CatalogueFilters`, debounce, catégories, contrôleur de pagination | Recherche temporisée, catégorie, bornes prix, tri et reset du curseur. | Prix invalide, zéro résultat, changement rapide et réponses désordonnées. | `catalogue-filters`, `catalogue-search`, `catalogue-controller`; export Android/Web n'exerce pas ces parcours. | Partiel | Tests unitaires avec services substitués ; comportement réseau réel et appareil non démontrés. |
| MOB-06 Détail/Contact — écran produit, services, route conversation | Lire détails publics puis lancer Contacter pour un produit vendeur différent ; route de conversation issue de la réponse service. | Identifiant inconnu/produit retiré, auto-contact, réponse invalide ou refus ; aucune confirmation fictive en mode réel. | `product-detail`, `contact-seller`, `api-services`, partie produit/contact de DEMO-01 ; campagne serveur SEC-MSG-03 valide la dérivation vendeur/participants et SEC-MSG-01/02 les lectures autorisées. | Partiel | Le contact sur le téléphone est simulé ; l'autorisation et le comportement produits/retirés appartiennent aussi au serveur et au produit réel. |
| MOB-07 Profil — `CurrentProfile`, contrôleur, session/logout | Lire/modifier uniquement les champs publics permis et se déconnecter. | Refuser champs rôle/propriétaire ; mutation en erreur préserve la saisie ; A n'apparaît pas sous B. | `current-profile`, `profile-controller`; nettoyage privé exercé dans DEMO-01 avec session/store doubles. | Partiel | Aucun profil API réel sur appareil ; le scénario téléphone confirmé n'inclut pas une mise à jour de profil. |
| MOB-08 Résilience — Axios, contrôleurs retry, `AppState`, Socket transport | Montrer erreur/reprise explicite, timeout borné, suspendre/reprendre l'activité au premier plan. | Hors ligne, 429, anciens appels, timeout ; ne pas rejouer une mutation non idempotente. | `http`, `mobile-resilience`, `storage-deadline`, tests de socket et contrôleurs ; les modules réseau ont des doubles. Campagne réelle serveur teste les quotas SEC-MSG-14/15. | Partiel | Coupure suivie de reprise sur Android n'a pas été faite. Le 429 réel du serveur n'est pas un test de la reprise HTTP mobile. |
| MOB-09 Ergonomie — composants communs, thème, `KeyboardPage`, labels | Parcourir les écrans avec lecteurs/labels, toucher les actions et utiliser clavier. | Grande police/clavier n'empêchent pas de lire/saisir les champs et d'atteindre actions. | Inspection des composants et tests de rendu/interactions ; le rapport utilisateur indique que le parcours de base Android fonctionne. | Partiel | Aucune preuve Android conservée avec grande police, clavier, TalkBack/lecteur d'écran, contraste mesuré ou dimensions tactiles par écran. |

## Matrice MSG-01 à MSG-06

| Réf. / composants concernés | Scénario nominal | Scénario d'échec | Test exécuté et preuve | Statut | Limite ou action restante |
|---|---|---|---|---|---|
| MSG-01 Contact/création/liste — `conversationsController`, services, écran liste | A contacte une annonce de B ; serveur trouve/crée et liste les conversations autorisées. | C liste une conversation, vendeur/participants forgés, deux demandes concurrentes. | `contact-seller`, `conversations-controller`, `conversations-list`; campagne serveur SEC-MSG-01 à 03 vérifie liste, tiers et identités dérivées sur PostgreSQL. | Validé côté serveur ; partiel mobile | Le test HTTP serveur ne valide pas l'interface Expo sur API réelle ni une création depuis le téléphone. |
| MSG-02 Historique — contrôleur conversation, REST paginé, fusion | Lire pages autorisées en ordre `seq` et fusionner événements arrivant pendant chargement. | C/curseur étranger interdit ; doublon, trou, ordre inversé ou réponse tardive ignorée. | `conversation-recovery.test.ts`, `conversation-screen.test.tsx`, historique de DEMO-01 simulé ; campagne INT-MSG-05 valide reprise serveur avec pagination cursor après `afterSeq`. | Validé pour le protocole serveur ; partiel client | Fusion mobile comparée à son jeu de données simulé ; pas de comparaison historique d'une session Expo réelle à PostgreSQL. |
| MSG-03 Envoi/accusé — écran conversation, controller, Socket/REST | Même contenu reçoit DTO canonique après persistance ; affichage confirmé par ID/seq serveur. | Accusé perdu, refus, envoi trop long, clé réutilisée avec contenu différent ; aucun faux succès. | `conversation-screen`, `conversation-recovery`, `realtime-transport`; SEC-MSG-05/06 et INT-MSG-06 testent persistance, idempotence et réponse canonique côté backend réel. | Validé côté serveur ; partiel mobile | DEMO-01 utilise une fausse socket ; aucun envoi d'Expo vers le serveur n'est attesté. |
| MSG-04 Rooms/session — provider realtime, manager/socket transport, handlers backend | A/B rejoignent après autorisation ; sortie et changement de compte nettoient l'abonnement. | C, sender/room falsifié, jeton absent/expiré/révoqué, retrait participant ; aucune diffusion au tiers. | `realtime-manager`, `realtime-navigation`, `realtime-transport`; SEC-MSG-04, 07–11 testent ces refus réels, y compris révocation/expiration après join. DEMO-01 seulement avec FakeSocket. | Validé côté serveur ; partiel mobile | La session de test backend n'est pas SecureStore du téléphone ; échange mobile réel manquant. |
| MSG-05 Reconnexion/reprise — `realtimeManager`, `conversationController`, `messages` | Rejoindre de nouveau, commencer depuis dernier `seq` contigu, suivre ensuite le cursor jusqu'au rattrapage, fusionner sans doublon. | Coupure avant/après commit, événement manqué, accusé perdu, arrivée simultanée ; ne pas avancer le curseur au-delà d'un trou. | `conversation-recovery.test.ts` et `demo-journey.test.tsx` avec doubles ; serveur INT-MSG-03/05/06 compare probes, REST et PostgreSQL, 8/8 cas réussis. | Validé pour probes backend ; partiel client | Aucun client Web ou Expo natif n'a participé à la reprise serveur. Campagne appareil/API reste nécessaire pour le critère complet. |
| MSG-06 Validation/limites — schémas, encodage, erreurs/quotas REST+socket | Texte normalisé borné, un seul envoi conforme via l'un des transports. | 2 001 caractères, enveloppe >8 Kio, Unicode invalide, quota utilisateur/conversation. | Tests de schéma et transport ; SEC-MSG-12–16 couvre limite, enveloppe et quotas sur backend réel. | Validé côté serveur ; partiel mobile | Les limites communes sont prouvées serveur. Les appels depuis l'application native et affichage réel du 429 restent à faire. |

## Résultats de sécurité et interopérabilité

La campagne A/B/C a 19 cas réussis, aucun échec/en attente, services partagés sans doubles et PostgreSQL 16.16 dans un réseau/base temporaires isolés ; le nettoyage est réussi. Elle couvre tiers C, historiques/listes, falsification d'expéditeur/participants, join, REST/Socket.IO, idempotence, révocation après ouverture de socket, retrait de droits, tailles et quotas. La campagne de protocole séparée a 8/8 scénarios réussis sur les services réels. Les rapports eux-mêmes indiquent qu'il n'y avait ni interface Web réelle ni client mobile natif.

**Conclusion :** sécurité des opérations serveur testées : validée selon ces cas précis. Interopérabilité de protocole : validée par probes Node. Interopérabilité de l'application Web Hanane avec l'application Android Expo : bloquée, car son interface n'était pas présente dans l'environnement de campagne. Reprise de l'implémentation mobile : validée dans des tests à doubles, pas en intégration appareil-serveur. Le compte A puis B est validé dans les tests de nettoyage simulés ; le basculement A/B réel appareil/backend reste à effectuer.

## Guide d'installation et lancement

Voir le [guide de démonstration locale](demo-mobile.md). Commandes usuelles depuis `mobile/` :

```powershell
npm ci
npm run typecheck
npm test
npm run demo:policy:test
npm run demo:go:mock
```

Node attendu : `>=24.3 <25`, npm et `package-lock.json` de `mobile/`. Le contrôle de réinstallation isolée avait expiré ; les modules directs installés correspondaient au lockfile mais une installation propre complète n'a pas été confirmée dans cet environnement. Lancer npm à la racine échoue car elle ne possède pas de `package.json`.

Pour une API cible, définir uniquement `EXPO_PUBLIC_API_MODE=real`, `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_API_TIMEOUT_MS` et `EXPO_PUBLIC_ALLOW_LOCAL_HTTP`. Toute variable préfixée `EXPO_PUBLIC_` est embarquée publiquement : jamais de secret, mot de passe, clé privée ou jeton. API et socket partagent l'origine calculée ; Socket.IO utilise `/socket.io`, namespace `/` et `auth.accessToken`, sans jeton dans l'URL. HTTPS et certificat valide sont requis pour la cible. HTTP privé n'est admis qu'en développement local, explicitement activé ; ne pas désactiver TLS. La validation release reste bloquée sans cible HTTPS réelle.

Android USB : activer débogage et autoriser ADB ; `adb reverse tcp:8081 tcp:8081`. Pour joindre une API locale du PC ajouter `adb reverse tcp:3000 tcp:3000` et configurer l'URL dev `http://127.0.0.1:3000/api/v1`, puis `npm run demo:go:mock -- --localhost` pour le mock ou `npm run demo:go -- --localhost` pour le serveur réel. Sur émulateur Android standard, l'hôte PC est généralement `10.0.2.2`; sur Wi-Fi privé, utiliser son IP LAN. Expo Go n'est qu'une coquille de développement : ne vaut pas APK propre. L'Android Platform 37 et NDK requis manquaient au dernier précontrôle ; aucun build APK n'a été réalisé.

## Architecture et contrats réellement implémentés

Le code mobile est sous `mobile/app/` (Expo Router), `mobile/src/features/` (écrans/contrôleurs), `mobile/src/services/` et `mobile/src/schemas/` (REST/Axios, validation runtime, session, stockage sécurisé, temps réel) et `mobile/src/tests/`. API `/api/v1`. L'accès reste mémoire ; le refresh est destiné à SecureStore Android/iOS. Les données privées ne sont pas un cache web/AsyncStorage. Le client et les contrôleurs suppriment les données au changement de session. Le contrat message utilise `conversationId`, `clientMessageId`, `body`; expéditeur et room sont calculés côté serveur. Message canonique ordonné par `seq`; idempotence clé+contenu. Historique initial/reprise : `afterSeq` égal au dernier préfixe contigu, pages suivantes par `cursor` uniquement. La socket reconnectée n'implique pas que l'historique est synchronisé.

Détails de transport : [contrat final](protocole-messagerie-final.md), [reprise mobile](reprise-messagerie-mobile.md), [socket mobile](socket-mobile.md), [session](session-mobile.md), [client API](client-api-mobile.md). Le cahier est prévisionnel ; cette matrice remplace ses cases à cocher pour le statut présent.

## Plateformes et vérifications

| Cible | Test observé | Statut |
|---|---|---|
| Windows, Node 24.18/npx | TypeScript, Jest ciblé, 7 tests Node, démarrage Metro, exports Web et Hermes Android exécutés le 4 décembre ; détails dans la preuve mobile. | Validés au niveau indiqué, avec doubles pour le parcours. `npm ci` isolé expiré. |
| Android physique, Redmi, Expo Go 58.0.5 | ADB autorisé observé par l'agent. Testeur confirme le parcours fictif de base le 5 décembre. | Rapport manuel utilisateur, non observé indépendamment ; SecureStore natif/relaunch/coupure réelle pas évalués. |
| Android APK autonome | Pas d'APK. Platform 37 et NDK absents lors du précontrôle. | Bloqué. |
| iOS | Pas de Mac/Xcode/simulateur ni test appareil rapporté. | Non exécuté. |
| Web navigateur | `expo export --platform web` réussit. SecureStore Web est indisponible et bloque les parcours privés. | Compilation seulement ; interopérabilité Hanane-mobile non validée. |
| Backend + PostgreSQL | 19 tests de sécurité et 8 probes protocolaires, vrais services et PostgreSQL 16.16 temporaire ; campagnes précédemment exécutées depuis le terminal de l'utilisateur. | Validées pour ces probes backend. Elles n'attestent pas l'exécution des interfaces mobiles/Web. |

La preuve `demo-mobile-validation.json` date du 4 décembre, avant le testeur Android du 5 décembre : sa ligne « appareil non exécuté » est historique pour l'existence d'un parcours Android de base, et demeure exacte pour le parcours Android/API réelle, SecureStore natif et tests de résilience. Le résultat du testeur est dans `demo-mobile-android-manuel.json` avec provenance distincte.

## Menaces, corrections et limites

Menaces réduites par code/tests : BOLA/accès tiers, expéditeur ou identifiant de participant forgé, fuite vers room après révocation ou expiration, rejeu idempotent contradictoire, tailles/quota, erreurs/faux succès, accès aux anciennes données après logout, réponse obsolète, TLS désactivé, secret public, HTML non fiable et destination arbitraire. Les preuves serveur attestent les contrôles 1–16 du rapport ; les tests client attestent seulement le comportement local testé.

La revue source trouve un refresh SecureStore, accès mémoire, nettoyage génération/session, aucune écriture de stockage ordinaire identifiée dans le code de production inspecté, aucune option de TLS bypass, aucune permission sensible explicitement déclarée dans `app.json` et garde HTTPS en livraison. Limites : pas d'analyse de l'historique Git exhaustive ni du binaire, pas de manifeste Android fusionné/Info.plist, sauvegarde native non observée, pas de certificat d'une cible testée. L'audit npm du 3 décembre signale 20 alertes modérées, zéro haute et zéro critique après correctifs ; ce relevé est daté et ne constitue pas un audit exécuté aujourd'hui.

Le mock rend les écrans utilisables ; il ne simule pas une vraie Socket.IO ni une persistance serveur. Aucun résultat mock n'est présenté comme preuve de révocation ou de sécurité serveur.

## Transmissions d'équipe

| À | Éléments à transmettre / valider |
|---|---|
| Mohamed — backend | Garder les contrôles testés : participants/vendeur/expéditeur dérivés serveur, revalidation d'autorisation sur chaque opération et destinataire d'une room, logout/expiration révoquent les sockets existantes, séquence sans trou et pagination, unicité/idempotence, quotas partagés. Fournir une URL HTTPS de test et une procédure d'identifiants A/B/C fictifs ; toute évolution de seuil/contrat doit être alignée avant test natif. Les campagnes valident le commit/hachage indiqué dans leurs JSON, à comparer au backend courant avant réutilisation. |
| Hanane — Web | Fournir la branche/app Web et une URL de démonstration. Rejouer les 8 cas de `interoperabilite-mobile-web.md` entre deux interfaces réelles : émission dans chaque sens, clients simultanés, changement de conversation/session, reconnexion, idempotence, refus C et égalité des champs canoniques. Fournir versions/empreintes et résultats expurgés ; les probes Node actuels ne valident pas son interface. |
| Abdelilah — CI/livraison | Lire `revue-securite-mobile.md`, les preuves source/audit et ce guide ; intégrer seulement les commandes existantes après accord pipeline. Résoudre les 20 alertes modérées restantes, fournir configuration de build/API HTTPS, inspecter manifeste, permissions, signatures, debug et artefact autonome. Les workflows ne sont pas modifiés par cette recette. |

## Scénario de soutenance

Durée proposée : 7–9 minutes. Le segment sur appareil est explicitement **simulation Expo Go**. Le segment serveur montre le rapport d'une campagne réelle déjà exécutée, pas une requête directe depuis le téléphone.

1. **Fonction réussie (1 min)** — Ouvrir l'application Expo Go mock et montrer connexion fictive, catalogue, détail produit et accès conversation. Afficher la bannière de simulation.
2. **Accès interdit (1 min)** — Montrer SEC-MSG-04 et SEC-MSG-08/09 dans le rapport serveur : le tiers C ne rejoint pas/envoie pas et aucun événement n'est livré à une session révoquée restée dans la room. Dire clairement que c'est la campagne PostgreSQL du serveur, non l'application mobile en direct.
3. **Coupure et reprise (2 min)** — Montrer DEMO-01 automatisé : le faux serveur garde un message pendant la coupure ; après reconnexion le faux client attend le join autorisé, REST récupère le manquant et la vue n'affiche qu'une copie. Puis montrer INT-MSG-05/06, reprise et accusé perdu vérifiés sur les probes/backend réel. Ne pas prétendre avoir coupé le réseau sur l'Android.
4. **Vulnérabilité corrigée (1–2 min)** — Présenter la fuite potentielle d'une room déjà rejointe après révocation. Montrer le test SEC-MSG-08/09 exécuté sur vrai backend/PostgreSQL qui confirme l'absence de livraison après révocation et le refus d'historique, avec état et empreintes du JSON. Ne pas affirmer qu'une vulnérabilité exploitée en production a été trouvée ; la preuve démontre la correction/protection des scénarios.
5. **Clore par les limites (1 min)** — Web UI de Hanane, échange app-à-app, API Android réelle, SecureStore natif et APK autonome non validés ; énoncer les prochaines étapes depuis le tableau.

### Solution de secours identifiée

Si Expo Go/USB/Metro échoue pendant la soutenance, utiliser les **captures d'écran/vidéo et la sortie terminal préparées au préalable par Anas**, accompagnées du rapport DEMO-01 et de la preuve serveur expurgée. Aucun enregistrement n'est actuellement conservé dans le dépôt : le préparer avant la soutenance et vérifier qu'il ne contient ni numéro de série, courriel réel, jeton, adresse IP publique ou conversation privée. Si aucun enregistrement n'a été préparé, basculer vers les captures codées de test (pas vers une fausse démonstration live) et nommer ce secours comme présentation enregistrée/visuelle.

## Questions probables du jury

| Question | Réponse appuyée sur l'implémentation |
|---|---|
| Pourquoi deux transports pour les messages ? | Socket.IO transmet en direct ; REST sert l'historique et la reprise. Les services serveur gardent l'autorisation et la logique métier communes. Le client choisit un transport par envoi et ne bascule pas silencieusement après timeout. |
| Comment empêchez-vous les doublons ? | UUID `clientMessageId` stable par envoi logique ; serveur renvoie le canonique si clé et texte identiques et refuse un texte différent. Le client fusionne par identité/clés et vérifie `seq`. Les tests serveur SEC-MSG-06 et INT-MSG-06 portent les preuves réelles. |
| Pourquoi ne pas reprendre depuis le maximum reçu ? | Des trous peuvent exister. Le curseur est le dernier numéro contigu confirmé ; `afterSeq` est utilisé à l'entrée, puis `cursor` seul pour les pages suivantes. Le test mobile vérifie la logique avec doubles, le probe serveur INT-MSG-05 compare au jeu persistant. |
| Une room autorise-t-elle tout le reste ? | Non. Le serveur vérifie à nouveau session et participation à chaque opération et avant diffusion aux destinataires. SEC-MSG-08/09 teste révocation après join. |
| Que nettoie le logout ? | Le contrôleur de session invalide les réponses anciennes, efface état privé mémoire, ferme socket et listeners et tente la révocation. L'échec est signalé. Le chemin Android rapporté est mock ; la révocation native de session n'a pas été intégrée au téléphone. |
| SecureStore garantit-il un jeton effacé physiquement ? | Non. Le client y place seulement le refresh sur Android/iOS et gère les erreurs ; tests unitaires/mock vérifient l'adaptateur. L'effacement natif, sauvegarde et appareil compromis demandent inspection et essais sur le build ciblé. |
| Le site Web communique-t-il avec l'app ? | Le protocole a passé 8 probes du backend réel. Les applications Web et mobile n'ont pas été exécutées ensemble. L'interopérabilité UI reste à valider avec Hanane. |
| L'application est-elle prête pour le store ? | Non. C'est Expo Go/mock et export JS. Pas d'APK/AAB signé, pas de manifeste final inspecté, pas d'URL HTTPS de cible ni contrôle de livraison réussi. |
| Quel est le statut A/B/C ? | Backend : 19 cas A/B/C réels sur PostgreSQL 16.16, 0 échec. Mobile : tests de changement/cleanup avec doubles et parcours mock rapporté par l'utilisateur. A/B natif contre le serveur : restant à exécuter. |
| Quelles faiblesses restent ? | Web réel, cible HTTPS, SecureStore et cycle de vie natifs, installation propre npm (tentative isolée expirée), APK de livraison, lecteurs d'écran/grande police sur téléphone, alertes modérées. Les statuts sont détaillés ci-dessus. |

## Commandes/procédures restantes

Pour refaire uniquement la suite mobile dans `mobile/` : `npm ci`, `npm run typecheck`, `npm test`. Pour lancer le mock par USB : `adb reverse tcp:8081 tcp:8081`, `npm run demo:go:mock -- --localhost`. Avec une cible réelle, renseigner l'URL HTTPS fournie par Mohamed puis suivre `demo-mobile.md` et `resilience-accessibilite-mobile.md` ; ne pas inventer une URL ou utiliser une base réelle de production.

Pour rejouer les campagnes serveur, seulement lorsque Docker Desktop est disponible, suivre les scripts isolés `node --import ./backend/node_modules/tsx/dist/loader.mjs backend/scripts/run-messaging-security.ts` et `node --import ./backend/node_modules/tsx/dist/loader.mjs backend/scripts/run-messaging-interop.ts`. Ils créent leur base PostgreSQL temporaire et suppriment leurs propres ressources. Vérifier après exécution le statut, les cas et les empreintes ; ne pas présenter un résultat `blocked` comme un succès. Ces campagnes sont antérieures à cette recette et n'ont pas été rejouées le 5 décembre.

`git diff --check` est le contrôle documentaire à exécuter avant soumission. Les documents composant cette recette sont des synthèses de preuves existantes ; ils n'ajoutent aucun résultat de test.
