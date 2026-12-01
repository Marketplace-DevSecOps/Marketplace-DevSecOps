# Session mobile — fonctionnement et preuves

Complément courant : les [formulaires d’authentification](formulaires-auth-mobile.md) et `sessionTransport.ts` adaptent désormais login/refresh aux réponses du backend distant. L’écart de DTO décrit dans le relevé initial ci-dessous est traité ; le conflit de refresh reste géré par fermeture prudente et reconnexion. Les preuves de cette étape initiale restent historiques ; aucune validation serveur/native n’est ajoutée.

Étape du 29 novembre 2026, sur les changements locaux après `7271595`. Périmètre : `mobile/` et documentation Anas. Le [contrat REST mobile initial](rest-mobile.md) est conservé dans cette implémentation. Les tests portent sur cette base locale, dont le backend ne montait que health ; aucune validation de révocation serveur n’est revendiquée.

## Écart découvert lors de la publication

Le contrôle distant a trouvé `develop` à `d6d9fac92fe60b261654f2c321e16ad65b893685`, 30 commits après la base locale. Ces commits backend sont conservés. Les fichiers mobile et Anas ne se recouvrent pas avec leurs changements.

Le backend distant implémente désormais l’authentification. Ses décisions dans [team-sync.md](../backend/team-sync.md) et [session-policy.md](../backend/session-policy.md) diffèrent du contrat mobile initial : login avec `expiresIn` au lieu des expirations absolues et de `tokenType`, refresh sans `user`, utilisateur avec champs supplémentaires, et traitement serveur du doublon de refresh par 409. Une adaptation mobile dédiée reste nécessaire ; les schémas actuels refuseront ces réponses réelles. Les tests simulés ci-dessous ne prouvent pas la compatibilité avec ce nouveau backend. La publication de cette étape ne prétend donc pas fournir un parcours d’authentification réel opérationnel.

## Persistance et composition

Le contrôleur `mobile/src/services/sessionController.ts` reçoit le service auth, un adaptateur de stockage et une horloge injectable. Le runtime partage ce contrôleur avec le fournisseur React et le client Axios. Les appels auth utilisent un transport séparé sans renouvellement récursif ; en mock, les deux transports partagent le même registre fictif.

Le jeton d’accès ne quitte pas la mémoire du processus pour être persisté. Le contexte React expose uniquement état, identité minimale et actions. Aucun jeton, mot de passe ou corps d’erreur brut n’est journalisé ou ajouté aux variables publiques.

`secureStorage.ts` stocke seulement un enregistrement versionné contenant le refresh et l’audience publique de l’API. Les clés `marketplace.refresh.real.v1` et `marketplace.refresh.mock.v1` sont distinctes ; une audience différente est rejetée. Le compte et le jeton d’accès ne sont pas enregistrés. SecureStore utilise `WHEN_UNLOCKED_THIS_DEVICE_ONLY` et le service Keychain `secure-marketplace.auth.v1`.

Seule dépendance ajoutée : `expo-secure-store ~58.0.3`, conformément à la [documentation officielle du SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/) et au manifeste de l’Expo installé. Le plugin active `configureAndroidBackup`. Lecture, écriture, JSON invalide, audience incompatible et effacement en erreur produisent des erreurs neutres sans détail natif.

## Restauration et renouvellement

1. Au démarrage, les vues privées restent fermées. Une seule restauration est partagée, y compris avec plusieurs déclenchements React.
2. Le refresh lu dans SecureStore n’ouvre aucune session à lui seul. Il est transmis une seule fois à `POST /auth/mobile/refresh`.
3. Le DTO complet est validé à l’exécution, avec expirations futures. La nouvelle preuve est écrite avant de publier l’identité et de libérer les lectures en attente.
4. Pour une rotation d’une session active, le compte doit rester identique, le refresh doit changer et l’expiration absolue de famille ne doit pas augmenter.
5. Une échéance d’accès dépassée déclenche un renouvellement avant la requête privée ou au retour au premier plan. Il n’y a pas de minuterie de renouvellement en arrière-plan. Les expirations reposent sur l’horloge locale ; le refus serveur reste décisif.

Les renouvellements concurrents partagent une promesse par génération. Un 401 tardif pour une ancienne révision réutilise le jeton déjà renouvelé. Une lecture GET privée dispose d’au plus une reprise après renouvellement ; un deuxième 401 ferme la session. Les mutations ne sont jamais rejouées. Un appelant peut annuler son attente sans interrompre le renouvellement dont dépend un autre appelant.

Les routes auth, publiques et les requêtes d’une ancienne génération ne participent pas à cette reprise. Les 403, 404, 409, 429 et 5xx conservent leur normalisation et leurs délais, sans provoquer un renouvellement. Login, refresh et logout n’ont pas de boucle de reprise. Une réponse de refresh perdue ou invalide ferme la session et exige une nouvelle connexion ; l’ancien refresh n’est jamais rejoué.

## Déconnexion, panne et changement de compte

Chaque frontière de compte augmente une génération, retire l’identité et l’accès en mémoire, annule les requêtes privées et exécute tous les nettoyages enregistrés. La garde Router retire les destinations privées de la navigation. Le profil affiché vient uniquement du DTO de la session courante. Les futurs caches, brouillons et sockets devront utiliser `registerPrivateCleanup` ; aucun cache de messages ni socket n’existe encore.

Les opérations natives sont sérialisées, indépendamment du réseau. Une écriture déjà engagée pour A termine avant son effacement et avant l’écriture pour B. Les réponses anciennes, même si le transport ignore l’annulation, ne sont pas retournées aux écrans. Une preuve reçue trop tard est révoquée au mieux sans réinstaller le compte précédent ; un échec de cette révocation est signalé sans changer les identifiants de B.

| Situation | Comportement |
|---|---|
| Refresh expiré ou refusé/révoqué | Retrait de la session, nettoyage, effacement et reconnexion explicite. |
| Stockage inaccessible ou écriture de rotation impossible | Aucun nouvel accès privé ; nettoyage et tentative de révocation de la preuve reçue. |
| Déconnexion hors ligne | Fermeture locale immédiate ; résultat `unconfirmed` et message de limite serveur. |
| Déconnexion pendant login/restauration sans preuve disponible | Révocation non confirmée ; une preuve reçue ensuite est traitée comme obsolète. |
| Effacement SecureStore impossible | Signalement explicite, vues privées fermées et anciennes informations inutilisables dans le processus ; avant une restauration ultérieure, nouvelle tentative d’effacement. |
| Nettoyage privé qui lève une erreur | Les autres nettoyages sont exécutés, l’identité est retirée ; une nouvelle connexion est refusée tant que le nettoyage échoue. |
| Réponse de A après connexion B | Résultat écarté ; ni écriture du refresh A ni réinstallation de son identité. |

Le résultat de logout sépare `storageCleared`, `privateCleanupComplete` et `revocation`. `confirmed` désigne seulement un accusé 204 conforme reçu en mode réel ; cela ne constitue pas une preuve d’invalidation effective du serveur. En mock, le résultat est toujours `simulated` pour un succès simulé, avec une mention explicite dans l’interface. Aucun test mock ne valide une révocation réelle.

Si effacement natif et révocation échouent tous deux, le client ne peut garantir la suppression de la preuve sur le disque ni l’invalidation de la famille distante. Il conserve cette limite visible et ferme les vues privées. Après arrêt du processus, le verrou en mémoire disparaît : une preuve encore présente pourrait être reproposée au serveur lors d’une nouvelle restauration. Ce cas exige une vérification native/serveur et ne doit pas être présenté comme une déconnexion distante garantie.

## Configuration et plateformes

Les variables et adresses LAN, localhost, émulateur Android et appareil physique sont détaillées dans [client-api-mobile.md](client-api-mobile.md). Aucun secret n’est ajouté à la configuration. En réel, une API indisponible ou l’absence des routes auth ne produit pas de faux succès.

SecureStore est natif Android/iOS dans ce SDK. Sur Web, le stockage échoue explicitement et les vues privées restent fermées ; aucun repli vers un stockage navigateur n’est fourni. L’export Web est une vérification de compilation. Le Keychain iOS peut survivre à une réinstallation ; la restauration vérifie toujours le serveur. La conservation et l’accessibilité réelles selon l’OS restent à tester sur appareil.

Le registre du mock disparaît avec le runtime alors que son refresh peut rester dans SecureStore : la simulation peut refuser ce refresh à la relance. Les tests injectent un stockage et un serveur fictifs pour exercer les transitions ; ils ne prouvent pas une persistance native de bout en bout.

## Vérifications

Depuis `mobile/` :

```sh
npm run typecheck
npm test
npx expo install --check
npm run export:web
```

Résultats du 29 novembre 2026 sur Windows, Node 24.18 et npm 11.16 :

| Vérification | Résultat observé |
|---|---|
| TypeScript | `tsc --noEmit` réussi. |
| Jest Expo | Suite complète réussie : 103 tests sur 10 suites. Après ajout du dernier cas de révocation tardive, les 29 tests du contrôleur de session et le contrôle TypeScript ont été réexécutés avec succès ; 104 cas sont désormais présents. |
| Compatibilité Expo | `expo install --check` réussi en mode hors ligne, avec son avertissement sur cette limite ; le manifeste SDK installé recommande bien `~58.0.3`, version installée `58.0.3`. |
| Export Web | `expo export --platform web --max-workers 2` réussi sur la version finale, 977 modules, sortie `dist/` ignorée par Git. |
| Démarrage Metro | Processus démarré, URL annoncée sur 8089. Téléchargement DevTools refusé par l’environnement, repli annoncé ; les sondes HTTP locales ont expiré. Aucun rendu interactif validé. Processus de contrôle arrêté. |
| Documentation | Six fichiers UTF-8, 49 liens locaux résolus, lockfile npm cohérent avec package.json. |

| Tests ciblés | Périmètre de preuve |
|---|---|
| `session-controller.test.ts` | Restauration contrôlée, concurrence, expirations, rotations invalides, erreurs natives injectées, timeout, logout hors ligne, écritures en cours, réponses tardives et passage A/B. |
| `authenticated-http.test.ts` | 401 concurrents, écriture avant reprise, seconde erreur, absence de rejeu de mutation, ancienne réponse et annulation individuelle. |
| `secure-storage.test.ts` | Appels SecureStore simulés, options, contenu sans jeton d’accès, séparation réel/mock, audience, JSON invalide et indisponibilité. |
| `session-integration.test.ts` | Composition des vrais services mobiles avec un même adaptateur mock ; rotation et logout simulés. |
| `session.test.tsx`, `navigation.test.tsx` | Garde, abonnement, avis de limite, connexion et retrait de l’identité au logout avec contrôleur injecté. |

Aucun appareil ou émulateur utilisé. Aucune inspection de Keychain/Keystore et aucune API réelle d’authentification testée. Les contrôles de famille révoquée, replay côté serveur, durée absolue, autorisations et accès après logout restent à mener avec Mohamed. Le parcours iOS reste également à vérifier sur une plateforme adaptée.
