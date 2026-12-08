# Gestionnaire Socket.IO mobile

Interopérabilité au 1er décembre 2026 : [contrat final](protocole-messagerie-final.md) et [scénarios mobile/Web, client minimal et points pour Hanane](interoperabilite-mobile-web.md). L'application Web n'est pas présente dans les sources publiées inspectées ; aucune interopérabilité des interfaces n'est attestée par les doubles ou les probes Node.

Complément ultérieur : [écran de conversation et reprise fonctionnelle](reprise-messagerie-mobile.md). Le gestionnaire expose maintenant les événements et accusés de messages ainsi que la version et la cible du join. Il conserve le drapeau de transport historySynchronized=false ; la preuve de rattrapage appartient au contrôleur de conversation. Les délais de reconnexion sont désormais progressifs et aléatoires. Les limites sans historique/envoi décrites ci-dessous concernent la première étape du gestionnaire.

Étape du 30 novembre 2026, limitée au mobile et à sa documentation. Elle ajoute le transport et le cycle des abonnements, sans historique, envoi ou reprise fonctionnelle.

## Serveur réellement publié

Le serveur distant a été relu à [840f86192bc512617c560c0bd2ed66f10e925746](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/tree/840f86192bc512617c560c0bd2ed66f10e925746). Mohamed a depuis livré les modules produits, conversations et messages, leur logique partagée, ainsi que `createRealtime` et son montage sur le serveur HTTP. Ce montage réutilise `messaging.socket.ts` sans le modifier. Ces constats remplacent les anciennes mentions de routes manquantes dans les relevés des étapes précédentes ; ils restent des constats de code, sans nouvelle preuve PostgreSQL ou de déploiement.

Le handshake attend toujours `auth.accessToken`, namespace `/`, chemin `/socket.io`. Une socket est liée au jeton vérifié à son ouverture ; modifier seulement `socket.auth` sur une connexion ouverte ne réauthentifie pas les opérations serveur. Les événements join/leave attendent uniquement `{ conversationId }`, avec accusés `{ ok: true, data }` ou `{ ok: false, error, retryAfterSeconds? }`.

Le DTO de conversation livré revient au contrat Anas : `buyer`, `seller`, `lastMessage`, `lastMessageSeq`, produit et dates. Le client réel et le mock utilisent maintenant ce même schéma strict. L'ancien format `role`/`counterpart` est rejeté. Le correspondant et l'aperçu sont validés pour le compte courant avant affichage ; le texte reste brut. Cette adaptation nécessaire évite que le nouveau backend soit rejeté par la liste mobile précédente.

## Dépendance et documentation vérifiée

`socket.io-client` 4.8.4 est la seule dépendance directe ajoutée. La [matrice officielle](https://socket.io/docs/v4/client-installation/) confirme la compatibilité client 4.x/serveur 4.x et l'inclusion des types. L'[API du client](https://socket.io/docs/v4/client-api/) prévoit React Native, l'inscription/retrait des listeners et l'arrêt explicite. Les [options officielles](https://socket.io/docs/v4/client-options/) définissent auth, autoConnect, forceNew et les reconnexions.

Installation avec npm et le lockfile existant. La tentative réseau a échoué avec ECONNRESET ; npm a ensuite installé la version exacte hors ligne depuis le cache disponible, avec contrôle d'intégrité des archives. Sept paquets transitifs sont ajoutés et aucune version préexistante du lockfile mobile ne change. Le lockfile garde les URL du registre et les intégrités, sans dépendance vers un dossier backend ou un cache local.

## Instance, activité et nettoyage

Un registre WeakMap associe un gestionnaire à chaque service de session. Le SessionProvider principal monte son RealtimeProvider. Les acquisitions sont comptées : plusieurs consommateurs de la même instance partagent une seule connexion. La dernière libération ferme complètement le transport. Les écrans ne construisent jamais leur propre socket.

Le transport utilise un Manager isolé (`forceNew: true`, `multiplex: false`), avec `autoConnect: false`, `reconnection: false`, `retries: 0` et un délai de connexion de 10 secondes. Le gestionnaire inscrit les trois listeners connect/connect_error/disconnect une seule fois par socket, avant connect(), puis les retire avec leurs références exactes. Aucun listener n'est ajouté dans connect. Le jeton figure uniquement dans auth.accessToken, jamais en query, URL, en-tête additionnel, stockage ordinaire ou état public du gestionnaire. L'arrêt efface aussi socket.auth.

AppState arrête le transport à l'arrière-plan ou pendant inactive. Le retour au premier plan autorise à nouveau la session puis ouvre une connexion neuve. Il ne rétablit pas un ancien accès à une room sans nouvel accusé. Le démontage retire les observateurs AppState/session, ferme la connexion et annule tous les minuteurs et attentes d'accusés.

Le gestionnaire s'enregistre aussi dans registerPrivateCleanup. Une déconnexion, expiration rejetée ou connexion d'un autre compte ferme immédiatement l'ancienne socket et efface les intentions, rooms confirmées, erreurs, délais et budgets. Les lectures de jeton et les accusés tardifs sont liés à une génération ; ils ne peuvent pas créer ou remplir une connexion du compte suivant. Les anciennes fonctions de nettoyage d'écran n'enlèvent pas une intention du compte B.

## Réauthentification et budgets

Le contrôleur de session existant reste seul responsable des jetons, de SecureStore et du regroupement des renouvellements. Son credential en mémoire fournit maintenant aussi expiresAt, calculé depuis l'expiration déjà connue. Aucun jeton n'est ajouté au snapshot React et aucun décodage JWT parallèle n'est introduit.

Pendant refreshing, l'ancienne socket est fermée. Après installation réussie du nouveau credential, le gestionnaire effectue un nouveau handshake avec le nouveau jeton. À l'expiration de l'accès, il ferme aussi l'ancienne connexion et appelle authorize() ; le renouvellement est ainsi partagé avec les lectures REST concurrentes. Un échec de rotation ou de SecureStore suit le nettoyage de session existant. Une réponse ancienne ne peut pas installer le transport.

Un UNAUTHORIZED au handshake ou dans un accusé, ainsi qu'un `io server disconnect`, invalide le credential courant via rejectUnauthorized. Le client ne peut pas distinguer une révocation d'une autre invalidation imposée par le serveur : il ferme prudemment la session locale et demande une nouvelle connexion. Il ne tente pas un renouvellement en boucle sur ce refus. Un refus concernant un ancien credential ne peut pas révoquer une session plus récente, grâce au contrôle generation/revision existant.

Les erreurs de transport ont au plus trois tentatives automatiques au total par budget, première connexion comprise, avec attentes de 1 puis 2 secondes. Une brève connexion réussie ne réinitialise pas ce budget. Nouvelle identité, nouveau credential, retour au premier plan ou action explicite permettent un nouveau budget. Le timeout propre au gestionnaire borne aussi un handshake de namespace qui ne répond pas. Les erreurs applicatives normalisées et les erreurs d'abonnement exigent une reprise explicite ; Retry-After/retryAfterSeconds est respecté lorsqu'il est fourni, sans appel automatique à son expiration. Aucune mutation de message n'est émise ou rejouée.

## Conversations et autorisation

Le focus d'un écran acquiert une intention pour son UUID validé ; le blur ou le démontage la libère. Les intentions utilisent des identifiants de propriétaire distincts, ce qui rend leur nettoyage idempotent pendant une navigation rapide. La dernière intention active prévaut.

Les opérations de room sont sérialisées. Si un join devient obsolète avant son accusé, son résultat n'est jamais affiché comme la conversation active : le gestionnaire demande leave puis rejoint seulement la dernière destination. Les destinations intermédiaires inutiles sont ignorées. Les accusés sont strictement validés, y compris l'UUID retourné et lastMessageSeq, sans exposer de room libre ou de participant dans la requête. Une attente est bornée à 10 secondes.

Une erreur ou un accusé incertain de join/leave ferme toute la socket, ce qui évite de conserver une ancienne room dont la sortie ne serait pas confirmée. Une reconnexion ou rotation oublie la room confirmée puis demande un nouveau join pour la destination encore active.

joinedConversationId décrit uniquement l'abonnement confirmé de cette connexion. Ce n'est jamais une autorisation permanente ou un cache de permissions. Le serveur garde ses contrôles de session et de participation sur join/leave, les opérations et chaque livraison. Aucun booléen client n'autorise la lecture ou l'envoi à sa place.

## États et séparation de la reprise

L'écran de conversation affiche connexion, connecté, hors ligne ou erreur, avec reprise explicite et message de quota si nécessaire. Le mode mock REST ne fabrique pas un serveur Socket.IO : l'état reste hors ligne avec une indication explicite. Les tests peuvent injecter un transport fictif, mais ce double n'est pas un mode de succès utilisé en production.

historySynchronized reste toujours false. Le gestionnaire n'appelle pas l'historique, n'avance pas de repère de reprise depuis lastMessageSeq, n'utilise pas socket.recovered comme preuve de complétude et n'annonce aucun message livré. Aucun listener message:created ni bouton d'envoi n'est branché avant l'étape d'historique/synchronisation. L'écran indique que les messages ne sont pas chargés et qu'une connexion rétablie ne garantit pas leur récupération.

## Configuration et essais manuels

La configuration publique de l'API est réutilisée, sans nouvelle variable secrète. Le client dérive l'origine depuis EXPO_PUBLIC_API_URL et utilise `/socket.io`, sans traiter `/api/v1` comme un namespace. Un proxy doit transmettre les requêtes polling et les upgrades WebSocket sur ce chemin. Aucun jeton ne doit être ajouté aux URL du proxy ou de l'application.

Sur émulateur Android, l'URL de développement vers l'hôte est typiquement `http://10.0.2.2:3000/api/v1`. Sur appareil physique, utiliser l'adresse LAN accessible du serveur ; localhost désigne le téléphone. HTTP local reste soumis à l'option de développement existante. HTTPS est requis hors de cette exception. Voir la [configuration réseau existante](client-api-mobile.md).

Pour une validation réelle future : démarrer le backend actuel avec sa base et sa configuration de test, lancer Expo en mode réel, se connecter avec deux comptes de test autorisés, ouvrir/quitter une conversation, renouveler le jeton, passer en arrière-plan, couper/rétablir le réseau, puis révoquer la session et changer de compte. Vérifier que les anciennes rooms et données ont disparu. Ces essais ne doivent pas être présentés comme une preuve de reprise de l'historique.

## Organisation

| Fichier | Responsabilité |
|---|---|
| `mobile/src/services/realtime/realtimeManager.ts` | Instance active, session, délais, budgets et sérialisation des rooms. |
| `mobile/src/services/realtime/socketTransport.ts` | Adaptateur Socket.IO à construction différée, sans reconnexion implicite. |
| `mobile/src/services/realtime/protocol.ts` | Accusés, erreurs normalisées et délais serveur. |
| `mobile/src/services/realtime/runtime.ts` | Registre par service de session. |
| `mobile/src/features/realtime/RealtimeProvider.tsx` | Cycle React et AppState, acquisition/libération. |
| `mobile/src/features/realtime/ConversationTransport.tsx` | Focus de route, états accessibles et reprise explicite. |

## Preuves et limites

Les tests vérifient montage/démontage répété, partage, nettoyage des listeners et minuteurs, navigation rapide, accusés obsolètes, rotation, expiration, SecureStore inaccessible, compte A puis B, déconnexion hors ligne, révocation simulée, handshake bloqué, erreurs normalisées, quota et budget malgré des connexions brèves. Le mode mock ne valide pas une révocation réelle.

`npm test` réussit avec 360 tests dans 28 suites, dont 29 nouveaux tests : 23 gestionnaire, 4 navigation/cycle React et 2 adaptateur. Les scénarios de contrats de conversations sont actualisés pour le DTO livré. La suite initiale a détecté un enregistrement de nettoyage trop tôt dans le runtime sans configuration ; il est maintenant différé jusqu'à une session validée, et le catalogue public reste accessible. Les contrôles UTF-8, espaces finaux, cohérence des dépendances et 100 liens documentaires locaux réussissent.

`npm run typecheck` réussit. L'export `npm run export:web -- --max-workers 2` réussit avec 1043 modules, Expo en mode hors ligne. Il s'agit d'un contrôle de compilation ; aucune authentification Web native n'est revendiquée. Le graphe npm socket.io-client/engine.io-client/socket.io-parser est cohérent.

Les doubles de session et de transport ne valident pas JWT, PostgreSQL, permissions réelles ou révocation serveur. Le serveur distant est désormais implémenté mais n'a pas été déployé ou exécuté ici avec sa configuration et sa base. Aucun test sur appareil Android/iOS, cycle natif, SecureStore natif ou échange Web/mobile réel n'est attesté.
