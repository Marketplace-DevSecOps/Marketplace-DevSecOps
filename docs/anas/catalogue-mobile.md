# Catalogue mobile

Implémentation du 30 novembre 2026, limitée au mobile et à sa documentation, sans dépendance supplémentaire. Le catalogue public utilise le service produits, Axios et les schémas existants. Le mode mock doit être sélectionné explicitement ; une panne réelle produit une erreur visible sans données fictives de remplacement.

## Contrat utilisé

Les DTO, la pagination, OpenAPI et le routeur du dépôt distant ont été relus à la révision 5de27045b22213dcc923d9d163935bc1c24bb3c8. GET /api/v1/products reste absent du routeur et marqué non implémenté dans OpenAPI. Les tests ci-dessous ne valident pas cette API sur un serveur.

- Requête publique sans jeton : limite 20, tri newest, puis curseur opaque renvoyé par le serveur. Le service valide les réponses avant leur utilisation.
- Page : items et nextCursor, avec null pour la fin. Le curseur n'est ni interprété ni recalculé par l'interface.
- Carte : identifiant, titre, prix, devise et nom public du vendeur. Aucun courriel, secret ou champ privé n'est utilisé.
- Prix : affichage direct de la chaîne décimale suivie de la devise, par exemple 0.10 MAD. Aucune conversion flottante, calcul monétaire ou arrondi dans le catalogue.
- ProductDto ne prévoit aucune image ni source distante autorisée. Les cartes sont textuelles ; aucune image distante n'est chargée. Un éventuel média nécessitera un contrat de sources et un affichage de secours avant son ajout.

## Organisation et comportement

| Fichier mobile | Responsabilité |
|---|---|
| app/(public)/index.tsx | Branchement au service existant, accès publics et liens privés contrôlés. |
| src/features/catalogue/CatalogueList.tsx | FlatList native, états et actions de rafraîchissement/reprise. |
| src/features/catalogue/ProductCard.tsx | Carte accessible et destination produit validée. |
| src/features/catalogue/catalogueController.ts | Pagination, fusion, concurrence et annulation indépendantes de l'interface. |
| src/features/catalogue/useCatalogue.ts | Abonnement React et nettoyage au démontage ou changement de source. |

La FlatList n'est pas imbriquée dans la ScrollView de Screen. Les clés utilisent les UUID normalisés ; les cartes acceptent le retour à la ligne et la taille de police du système. Aucun calcul de hauteur fixe n'est imposé. La [documentation officielle FlatList](https://reactnative.dev/docs/flatlist) a été consultée pour la virtualisation, le rafraîchissement et le chargement en fin de liste.

Le premier chargement présente un indicateur. Une page vide initiale montre un état vide et permet de rafraîchir. Le défilement près de la fin charge la page suivante ; un bouton accessible permet aussi de la demander. Pendant cette opération, les cartes restent visibles avec un indicateur supplémentaire. La fin est affichée uniquement après une réponse valide sans curseur suivant.

Une seule requête logique est active par contrôleur. Les demandes concurrentes partagent son résultat. Le rafraîchissement annule une pagination en cours et repart sans curseur ; la liste précédente reste visible jusqu'au remplacement réussi. Chaque opération possède une génération : une réponse obsolète ne modifie jamais la liste, même si le transport ignore l'annulation. Le démontage et le remplacement du service invalident aussi les opérations en cours.

Les doublons sont éliminés dans chaque page et entre pages, sans changer l'ordre de la première occurrence. Le rafraîchissement remplace entièrement les anciennes pages. Une page ne contenant que des doublons suspend le chargement automatique ; le bouton de page suivante reste disponible. Un curseur identique ou cyclique est traité comme une réponse invalide et la page n'est pas ajoutée.

Une erreur initiale affiche une reprise explicite. Une erreur de pagination conserve les produits et le curseur ; Réessayer recharge uniquement la page en échec. Un rafraîchissement en échec garde les résultats précédents et l'indique. Les erreurs sont normalisées par le transport existant. Le délai Retry-After désactive la reprise avant l'échéance, y compris pour le geste de rafraîchissement. Aucun appel n'est automatiquement déclenché à l'expiration du délai.

La carte annonce le titre, le prix exact et le vendeur, avec rôle lien et indication du détail. Sa destination UUID est validée par les helpers de navigation existants. L'accès ouvre la route détail existante et le retour rejoint le catalogue. Le détail conserve sa mention d'écran provisoire : son chargement métier et l'action contacter appartiennent à MOB-06.

## Vérifications

Les tests ciblent les états initial/vide, la page suivante, les doublons, les demandes concurrentes, l'échec de pagination et sa reprise, les rafraîchissements réussi/refusé, l'annulation, les réponses anciennes, les curseurs cycliques et les délais serveur. Les réponses malformées traversent le vrai service, Axios et Zod avec un adaptateur réseau fictif ; un prix numérique est refusé avant affichage. Le test de navigation ouvre une carte publique puis revient au catalogue sans connexion.

Depuis mobile/, npm run typecheck réussit et npm run export:web -- --max-workers 2 produit le bundle Web (994 modules, mode Expo hors ligne). La suite complète npm test réussit : 220 tests dans 17 suites, dont 19 nouveaux tests du catalogue (11 contrôleur, 7 interface et 1 navigation). Les contrôles de liens locaux, d'encodage et d'espaces finaux réussissent.

Ces essais sont des simulations avec des produits fictifs et un environnement Jest Expo. Aucun parcours sur API produits réelle, appareil, émulateur ou lecteur d'écran natif n'est attesté. L'autorisation serveur reste obligatoire pour toute donnée privée.
