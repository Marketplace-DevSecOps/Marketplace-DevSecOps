# Navigation publique, session et liens entrants

Étape du 29 novembre 2026. Périmètre : mobile et documentation Anas. Les services, la session, les formulaires et les écrans provisoires sont réutilisés, sans nouvelle dépendance.

## Accès et démarrage

| Destination | Comportement |
|---|---|
| Catalogue / | Public, même après un échec de restauration ou une configuration API indisponible. Les annonces/recherche restent provisoires. |
| Produit /products/:id | Public, UUID v4 contrôlé ; cet écran provisoire ne prouve pas l’existence du produit. |
| Connexion et inscription | Publics, retirés de l’historique actif après validation de la session. |
| Profil et conversations | Groupe privé, disponible uniquement avec une identité validée par le contrôleur. |
| Restauration | Écran « Préparation de la session… », sans montage d’un écran privé. |
| Échec de restauration | Les demandes privées aboutissent à la récupération de session ; le catalogue reste consultable. |
| Lien non reconnu | Erreur neutre, sans exécution de la destination reçue. |

RootNavigator utilise Stack.Protected pour le groupe privé. L’état refreshing conserve uniquement une session déjà validée pendant son renouvellement. Une expiration/refus du contrôleur ferme le groupe et retire ses entrées de l’historique. Une preuve dans SecureStore ne suffit jamais à ouvrir une vue privée.

SessionRecovery présente le chargement et l’erreur avec nouvelle tentative explicite et accès au catalogue. L’absence de stockage natif ou de configuration API ne transforme pas le catalogue en ressource privée.

## Destination après connexion

La liste fermée de destinations dans destinations.ts comprend catalogue, profil, conversations et produits/conversations à UUID v4. Une destination de retour ne peut pas être un formulaire d’authentification ni l’écran d’erreur.

Les liens passent par ActionLink. Pour un visiteur, une demande privée devient une entrée de connexion avec returnTo validé. Le formulaire transfère cette intention en mémoire, puis remplace son URL par /login ou /register sans le paramètre. Le passage connexion → inscription → connexion conserve l’intention ; quitter ces écrans pour le catalogue l’abandonne.

Après connexion validée et écriture du refresh réussie, la garde des formulaires redirige vers la destination retenue, ou vers le profil par défaut. L’intention est consommée à l’arrivée. Les formulaires sont retirés de l’historique actif.

Les URL externes, chemins relatifs, groupes Router explicites, traversées, doubles encodages, fragments, paramètres dupliqués et chemins inconnus sont refusés. Les paramètres admis sont id pour une route dynamique et returnTo pour les formulaires. Une cible malformée ne provoque aucune ouverture externe : l’entrée native est refusée, ou le formulaire signale une destination ignorée et utilise le profil.

## Retour arrière et déconnexion

Les dispositions publiques et conversations définissent une ancre index, le groupe privé une ancre profil. Le détail d’une conversation utilise son historique local lorsqu’il existe, sinon un retour vers la liste. Ce repli est aussi enregistré pour le bouton matériel Android lorsqu’aucun historique local ne permet de revenir.

À la déconnexion, l’intention est supprimée avant l’action de session de l’interface. L’observateur du contrôleur couvre les déconnexions programmatiques. Une route privée visible à la sortie ne devient pas automatiquement une nouvelle intention. Les entrées privées disparaissent de l’historique ; la pile privée est aussi recréée par génération pour détruire les états locaux au changement de compte.

Le contrôleur continue d’annuler les anciennes requêtes et d’appeler les nettoyages privés enregistrés. Les futurs caches, brouillons et sockets devront utiliser registerPrivateCleanup. Aucun historique réel de messages ni socket n’est ajouté ici.

La fermeture locale reste effective hors ligne et l’avis de révocation non confirmée reste visible. Une ancienne URL éventuellement conservée par le navigateur repasse par les gardes et les autorisations API lors de sa réouverture.

## Liens produits

Schéma configuré dans app.json : secure-marketplace. Exemple exclusivement fictif :

~~~
secure-marketplace://products/33333333-3333-4333-8333-333333333333
~~~

app/+native-intent.tsx applique resolveIncomingLink aux entrées initiales et aux liens reçus pendant l’exécution. Seuls le schéma de l’application, les chemins internes autorisés et, en développement, l’origine Metro active fournie par Expo Linking sont acceptés. Le parseur contrôle le chemin brut avant la normalisation URL et n’effectue aucun appel réseau.

Dans Expo Go, remplacer l’adresse et le port par ceux réellement utilisés :

~~~
exp://192.168.1.20:8081/--/products/33333333-3333-4333-8333-333333333333
~~~

Le schéma personnalisé demande un nouveau build de développement installé sur appareil. Expo Go utilise exp/exps et le séparateur /--/. Aucun domaine HTTPS, Universal Link iOS ou Android App Link n’est configuré : aucun domaine métier n’a été fourni. Une URL HTTPS externe arbitraire n’est pas convertie en destination de l’application.

Les écrans contrôlent aussi leurs identifiants et paramètres. Les valeurs multiples, UUID hors contrat et paramètres inattendus ne sont pas utilisés pour présenter un objet. Aucun jeton, mot de passe ou autre preuve d’authentification n’est accepté dans les liens.

## Autorisation obligatoire côté serveur

Les protections de navigation sont ergonomiques. Elles évitent les écrans inadaptés et la réapparition de vues privées dans le parcours normal ; elles ne constituent pas une frontière d’autorisation.

Le serveur doit vérifier chaque jeton, la session active, les permissions et la participation à la conversation pour chaque requête REST et événement Socket.IO. Un UUID valide ou l’accès à une route ne prouve ni l’existence d’un objet ni le droit de le consulter. Les bundles, le code client et les URL ne sont jamais des preuves de permission.

## Vérifications et limites

- navigation-policy.test.ts : chemins, UUID, paramètres multiples, URL étrangères, traversées, encodages, origine Metro et module d’entrée natif.
- navigation-flows.test.tsx : visiteur, restauration en attente/refusée, expiration, catalogue malgré une panne, intention conservée/abandonnée, produit entrant, retour, déconnexion hors ligne depuis une conversation et passage A → B.
- navigation.test.tsx et session.test.tsx : régression des parcours existants et récupération de session.

Les données et identités sont fictives, avec le routeur réel du SDK dans Jest. Le contexte de test conserve les suffixes de modules pour filtrer +native-intent comme dans Metro ; les gardes et dispositions ne sont pas remplacées par des mocks.

Résultats du 29 novembre 2026 sur Windows, avec Node 24.18 et npm 11.16 :

| Commande / contrôle | Résultat |
|---|---|
| `npm run typecheck` | Réussi, après génération des types Router par le CLI Expo. |
| `npm test` | 201 tests réussis, 14 suites. Rapport local ignoré par Git : .expo/navigation-full-results.json. |
| `npm run export:web -- --max-workers 2`, EXPO_OFFLINE=1 | Réussi, 990 modules ; sortie dist ignorée par Git. |
| `expo start --offline --port 8091 --max-workers 2` | Metro démarré, URL annoncée et types générés. DevTools annonce un repli après un refus de téléchargement par l’environnement ; aucun rendu interactif revendiqué. Processus de contrôle arrêté. |
| Documentation et diff | Encodage UTF-8, liens locaux et contrôle des espaces vérifiés. |

Aucun appareil, émulateur, enregistrement du schéma par l’OS ni autorisation serveur réelle n’est validé par ces tests. Les liens entrants sont exercés en JavaScript et dans le routeur de test ; la réception effective par iOS/Android reste à vérifier sur un build installé.

Références consultées : [routes protégées Expo](https://docs.expo.dev/router/advanced/protected/), [liens entrants](https://docs.expo.dev/linking/into-your-app/) et sources installées d’Expo Router 58.0.32.
