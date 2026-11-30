# Secure Marketplace — mobile

Application Expo / React Native en TypeScript avec Expo Router. Le [client REST](../docs/anas/client-api-mobile.md), la [gestion de session](../docs/anas/session-mobile.md), les [formulaires d'inscription/connexion](../docs/anas/formulaires-auth-mobile.md), le [catalogue paginé](../docs/anas/catalogue-mobile.md), le [détail produit et le profil courant](../docs/anas/produit-profil-mobile.md) sont raccordés. Le [contact et la liste des conversations](../docs/anas/conversations-mobile.md) utilisent les services existants : POST limité à productId, navigation vers l'identifiant reçu, pagination, reprise et nettoyage par compte. Les routes serveur correspondantes restent absentes ; ces parcours sont validés uniquement en simulation.

Le DTO réel publié fournit role/counterpart sans dernier message : l'écran indique que l'aperçu n'est pas fourni. Seul le mock existant peut présenter son aperçu fictif validé. Le verrou du bouton limite les appuis concurrents dans l'interface ; l'unicité reste une garantie à implémenter côté serveur. Aucun POST n'est rejoué automatiquement et aucun message n'est envoyé par le contact.

Le détail rend uniquement du texte et les champs publics du DTO. Le profil permet de modifier uniquement le nom public. La saisie est conservée après erreur, puis effacée au changement de compte ou à la déconnexion. Les réponses anciennes sont invalidées. Les parcours de cette étape sont validés en simulation : le profil existe côté serveur, tandis que la route détail produit reste à implémenter.

Le catalogue inclut la recherche après 350 ms sans saisie, les catégories du service, les prix minimum/maximum, trois tris autorisés et la réinitialisation. Toute modification invalide les anciennes réponses et repart sans curseur. Les catégories utilisent le format serveur actuel { items } borné à 100, sans pagination. Les vérifications des filtres restent en simulation, la route produits étant encore absente.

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

Les futurs caches et clients Socket.IO devront enregistrer leur nettoyage via `registerPrivateCleanup`, comme la liste des conversations et le contact. Le détail de conversation reste provisoire : historique, envois et transport Socket.IO mobile restent à intégrer.

Le thème, les safe areas, les actions d'au moins 48 points et les labels accessibles sont conservés. La vérification avec lecteur d'écran et grande police sur appareil reste à effectuer.

## Versions

Expo 58.0.26, React Native 0.88.1, React / React DOM 19.3.0, Router 58.0.32 et React Native Web 0.21.4 suivent la matrice du SDK. Jest 30, jest-expo 58 et React Native Testing Library 14 composent l'environnement de test. Axios et Zod servent le client REST.

Seule dépendance ajoutée pour cette étape : `expo-secure-store ~58.0.3`, version recommandée par la [documentation officielle SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/) et le manifeste Expo installé. Le plugin conserve la configuration de sauvegarde Android recommandée. Les changements de configuration native demandent de reconstruire une éventuelle application de développement personnalisée.
