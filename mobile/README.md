# Secure Marketplace — mobile

La [recette finale Anas](../docs/anas/recette-finale.md) confronte le cahier individuel à l'implémentation, aux rapports et au test Android mock rapporté par l'utilisateur. Elle précise les statuts par référence et les validations native/API/Web qui restent à faire.

Démonstration locale du 4 décembre 2026 : [procédure Expo Go/Android USB, configuration et résultats réels](../docs/anas/demo-mobile.md). Depuis ce dossier, `npm run demo:go` exige une API réelle configurée ; `npm run demo:go:mock` affiche des données fictives sans serveur Socket.IO simulé. Ajouter `-- --localhost` pour le reverse USB. `npm run demo:check -- --metro --network` conserve un précontrôle expurgé. Le parcours complet dispose d'un test d'interface avec doubles ; APK, SecureStore natif et parcours appareil/API cible restent non validés tant qu'un téléphone autorisé et la cible manquent.

Revue du 3 décembre 2026 : [sécurité mobile, contrôles disponibles et transmission à Abdelilah](../docs/anas/revue-securite-mobile.md). Correctifs de configuration de livraison et dépendances, preuves expurgées et limites natives explicites ; STRIDE actualisé et Tier 1 sourcé avec correspondance à confirmer.

Les [scénarios d'interopérabilité avec le futur Web de Hanane](../docs/anas/interoperabilite-mobile-web.md) s'appuient sur le [contrat final observé](../docs/anas/protocole-messagerie-final.md). Les vecteurs JSON partagés sont vérifiés par 20 tests mobiles. L'application Web manque dans les branches consultées : aucun parcours entre interfaces Web et mobile natif n'est déclaré validé.

Le [relevé de résilience et d'accessibilité](../docs/anas/resilience-accessibilite-mobile.md) détaille les corrections réseau, 429, arrière-plan/premier plan, stockage bloqué et clavier, avec les preuves automatisées. Ces essais simulent les services et événements natifs sous Windows. Aucun téléphone ou émulateur n'est connecté/configuré ; clavier réel, police agrandie, lecteurs d'écran, fermeture forcée et API cible HTTPS restent non testés. L'export Web atteste seulement la compilation.

Le [détail de conversation et la reprise fonctionnelle](../docs/anas/reprise-messagerie-mobile.md) sont reconstruits sous Windows : historique REST paginé, envoi socket/REST choisi une seule fois, brouillon mémoire, accusés/événements réconciliés, identifiant conservé pour les nouvelles tentatives et rattrapage après join autorisé depuis le dernier numéro contigu. Les messages restent du texte. Déconnexion/changement de compte effacent ces données. Les vérifications mobiles sont simulées ; aucune intégration PostgreSQL ou plateforme native n’est déclarée validée.

Application Expo / React Native en TypeScript avec Expo Router. Le [client REST](../docs/anas/client-api-mobile.md), la [gestion de session](../docs/anas/session-mobile.md), les [formulaires d'inscription/connexion](../docs/anas/formulaires-auth-mobile.md), le [catalogue paginé](../docs/anas/catalogue-mobile.md), le [détail produit et le profil courant](../docs/anas/produit-profil-mobile.md) sont raccordés. Le [contact et la liste des conversations](../docs/anas/conversations-mobile.md) utilisent les services existants : POST limité à productId, navigation vers l'identifiant reçu, pagination, reprise et nettoyage par compte. Les services serveur sont désormais publiés à develop 840f861 ; les validations mobiles réalisées ici restent en simulation.

Le DTO réel livré contient buyer/seller/lastMessage, comme le mock. L'identité courante et l'aperçu sont validés avant affichage ; le format provisoire role/counterpart est rejeté. Le verrou du bouton limite les appuis concurrents dans l'interface ; l'unicité transactionnelle reste une garantie serveur non validée par ces essais mobiles. Aucun POST n'est rejoué automatiquement et aucun message n'est envoyé par le contact.

Le [gestionnaire Socket.IO](../docs/anas/socket-mobile.md) partage une connexion par session et instance active, envoie le jeton dans auth.accessToken, gère join/leave et ferme tout transport à la déconnexion. Une rotation ferme l'ancienne socket puis ouvre un nouveau handshake et redemande le join. Trois tentatives réseau automatiques au maximum par budget ; les refus d'authentification ne lancent pas de boucle de renouvellement. AppState suspend la socket en arrière-plan. Le mode mock REST ne simule pas une connexion temps réel. Une reconnexion ne signifie jamais que l'historique est récupéré.

Le détail rend uniquement du texte et les champs publics du DTO. Le profil permet de modifier uniquement le nom public. La saisie est conservée après erreur, puis effacée au changement de compte ou à la déconnexion. Les réponses anciennes sont invalidées. Les parcours de cette étape sont validés en simulation ; le détail produit et le profil sont désormais présents dans le backend publié.

Le catalogue inclut la recherche après 350 ms sans saisie, les catégories du service, les prix minimum/maximum, trois tris autorisés et la réinitialisation. Toute modification invalide les anciennes réponses et repart sans curseur. Les catégories utilisent le format serveur actuel { items } borné à 100, sans pagination. Les vérifications des filtres restent en simulation ; la route produits est maintenant présente dans le backend publié.

Le contrat backend distant a été vérifié à `f765bff` : règles d’inscription/connexion distinctes, réponses avec expiresIn, refresh sans utilisateur et utilisateur avec champs supplémentaires. Les services mobiles et l’adaptateur de session consomment ces formats. Les vérifications restent en simulation : aucune API réelle ni plateforme native n’a été validée. Le mode réel ne remplace jamais un échec par un succès fictif.

## Installation et commandes

Depuis `mobile/`, utiliser Node 24 LTS (au moins 24.3) et npm avec le lockfile du dossier :

```sh
npm ci
npm run typecheck
npm test
npm start
```

Depuis la racine du dépôt, utiliser `npm --prefix mobile test` ou entrer d'abord dans `mobile/`. La racine n'a pas de package.json.

Copier `.env.example` vers `.env` puis renseigner les variables publiques selon la [configuration réseau](../docs/anas/client-api-mobile.md). En réel, l'URL de l'API est obligatoire. Pour la démonstration fictive explicite : `EXPO_PUBLIC_API_MODE=mock`. Aucun secret ni jeton ne doit figurer dans ces variables.

Le compte fictif est `acheteur@example.invalid`, avec `Mock-passphrase-2026!`. Les inscriptions mock de démonstration utilisent aussi ce mot de passe fixe. La mention du mode mock reste visible. Son registre en mémoire disparaît au redémarrage : un ancien refresh mock peut alors être refusé et nécessite une nouvelle connexion.

## Session et plateformes

La [navigation finalisée](../docs/anas/navigation-mobile.md) garde le catalogue et les liens produits publics, réserve profil/conversations à une identité validée, conserve une destination interne contrôlée et supprime les anciennes vues privées après déconnexion. Ces gardes sont ergonomiques ; l’autorisation reste obligatoire côté serveur.

Le jeton d'accès reste uniquement en mémoire. Le refresh est enregistré dans `expo-secure-store` sur Android/iOS. Le profil n'est pas persisté. La restauration nécessite une réponse de renouvellement valide et la réussite de l'écriture de la nouvelle preuve avant d'ouvrir les vues privées.

Les renouvellements concurrents sont partagés. Seule une lecture GET privée peut être retentée une fois après un 401 et un renouvellement réussi. Aucun formulaire ni envoi de message n'est rejoué automatiquement. La déconnexion masque immédiatement les données privées, invalide les anciennes requêtes et tente l'effacement ainsi que la révocation. L'interface signale une révocation ou un effacement non confirmé.

SecureStore n'offre pas d'implémentation Web dans le SDK retenu. Sur navigateur, le catalogue et les écrans produits restent consultables après l’erreur contrôlée de préparation ; les vues privées restent fermées. Aucun repli vers localStorage/AsyncStorage ni session Web authentifiée. `npm run web` reste un contrôle de démarrage ; `npm run export:web` contrôle la compilation, sans valider une authentification native.

`npm run android` demande un appareil ou émulateur avec une version d'Expo Go compatible SDK 58. `npm run ios` demande un simulateur sur macOS ; cet hôte est Windows. Sur téléphone, le serveur API doit être accessible depuis le réseau du téléphone ; le tunnel Metro ne publie pas l'API. La documentation réseau détaille localhost, l'émulateur Android et l'adresse LAN.

Aucun test sur appareil, émulateur ni de révocation sur serveur réel n'est attesté. Les preuves et limites de cette étape sont dans le [relevé session](../docs/anas/session-mobile.md).

## Organisation

| Emplacement | Rôle |
|---|---|
| `app/` | Groupes publics et authentifiés, connexion et destinations provisoires. |
| `src/features/auth/` | Abonnement React au contrôleur, actions de session et premier plan. |
| `src/features/catalogue/` | FlatList, cartes accessibles, filtres temporisés, catégories et contrôleur de pagination. |
| `src/features/products/` | Détail public textuel, indisponibilité et action de contact. |
| `src/features/conversations/` | Contact, liste paginée, adaptation des DTO et isolation par session. |
| `src/features/messages/` | Écran, historique, envoi, fusion canonique, reprise contiguë et cache privé en mémoire. |
| `src/features/realtime/` | Provider partagé, AppState, focus de conversation et états de connexion. |
| `src/services/realtime/` | Socket.IO, contrôle de session, budgets, accusés et sérialisation join/leave. |
| `src/features/profile/` | Profil courant, modification du nom public et nettoyage par session. |
| `src/hooks/` | Utilitaires React communs, dont le compte à rebours de reprise. |
| `src/navigation/` | Garde commune et validation des identifiants de route. |
| `src/services/sessionController.ts` | Cycle de session, générations, rotation et nettoyage privé. |
| `src/services/secureStorage.ts` | Persistance native du refresh, erreurs sans détail sensible. |
| `src/services/sessionRuntime.ts` | Instance de session et services partagés ; même registre mock. |
| `src/services/http.ts` | Axios, annulation, erreurs, validation et unique reprise GET admissible. |
| `src/services/` et `src/schemas/` | Services typés et schémas des entrées/réponses. |
| `src/components/` et `src/theme/` | Présentation commune, états accessibles et avis de session. |
| `src/tests/` | Jest Expo, tests de contrôleur, transport, stockage simulé et navigation. |

Les futurs caches devront enregistrer leur nettoyage via `registerPrivateCleanup`, comme le transport Socket.IO, la liste des conversations, le contact et le contrôleur de conversation. Historique, envois et reprise fonctionnelle sont décrits dans le relevé de conversation ; leur validation native reste à effectuer.

Le thème, les safe areas, les actions d'au moins 48 points et les labels accessibles sont conservés. La vérification avec lecteur d'écran et grande police sur appareil reste à effectuer.

## Versions

Expo 58.0.26, React Native 0.88.1, React / React DOM 19.3.0, Router 58.0.32 et React Native Web 0.21.4 suivent la matrice du SDK. Jest 30, jest-expo 58 et React Native Testing Library 14 composent l'environnement de test. Axios et Zod servent le client REST.

L'étape session a ajouté `expo-secure-store ~58.0.3`, version recommandée par la [documentation officielle SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/) et le manifeste Expo installé. Le plugin conserve la configuration de sauvegarde Android recommandée. Les changements de configuration native demandent de reconstruire une éventuelle application de développement personnalisée.

L'étape temps réel ajoute uniquement `socket.io-client` 4.8.4 en dépendance directe, avec ses types intégrés. La compatibilité 4.x/4.x et l'utilisation React Native sont vérifiées dans la documentation officielle référencée dans le [relevé Socket.IO](../docs/anas/socket-mobile.md). Aucune version déjà verrouillée du mobile n'est changée.
