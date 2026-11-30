# Catalogue mobile

Complément courant : les cartes ouvrent désormais le [détail produit raccordé aux services](produit-profil-mobile.md). Le contact reste désactivé en attendant la messagerie. Le relevé catalogue initial ci-dessous garde ses résultats d'étape.

Implémentation du 30 novembre 2026, limitée au mobile et à sa documentation, sans dépendance supplémentaire. Le catalogue public utilise le service produits, Axios et les schémas existants. Le mode mock doit être sélectionné explicitement ; une panne réelle produit une erreur visible sans données fictives de remplacement.

Complément recherche et filtres : contrat relu à 9212a4c0cc40dd950a4d45d04971735ffe8e7b53. La saisie temporisée, les catégories du service, les bornes de prix, les tris et la réinitialisation sont maintenant raccordés. La route produits demeure absente ; la route catégories est implémentée côté serveur, avec une liste bornée non paginée. Cette disponibilité est un constat de lecture, sans essai réseau réel.

## Contrat utilisé

Les DTO, la pagination, OpenAPI et le routeur du dépôt distant ont été relus à la révision 5de27045b22213dcc923d9d163935bc1c24bb3c8. GET /api/v1/products reste absent du routeur et marqué non implémenté dans OpenAPI. Les tests ci-dessous ne valident pas cette API sur un serveur.

- Requête publique sans jeton : limite 20, tri newest, puis curseur opaque renvoyé par le serveur. Le service valide les réponses avant leur utilisation.
- Page : items et nextCursor, avec null pour la fin. Le curseur n'est ni interprété ni recalculé par l'interface.
- Carte : identifiant, titre, prix, devise et nom public du vendeur. Aucun courriel, secret ou champ privé n'est utilisé.
- Prix : affichage direct de la chaîne décimale suivie de la devise, par exemple 0.10 MAD. Aucune conversion flottante, calcul monétaire ou arrondi dans le catalogue.
- ProductDto ne prévoit aucune image ni source distante autorisée. Les cartes sont textuelles ; aucune image distante n'est chargée. Un éventuel média nécessitera un contrat de sources et un affichage de secours avant son ajout.

## Recherche et filtres

| Critère | Entrée et transmission |
|---|---|
| Recherche | Texte nettoyé aux extrémités, 100 points de code Unicode maximum selon OpenAPI. Vide : paramètre q absent. |
| Catégorie | GET /categories sans query ni Bearer, réponse stricte { items }, au plus 100 catégories actives avec id et label. Les UUID sont contrôlés. La liste vient du service, sans catégories ajoutées localement. |
| Prix minimum et maximum | Facultatifs, bornes inclusives 0.01 à 1000000.00 MAD et minimum inférieur ou égal au maximum. Entier ou une/deux décimales à la saisie, point ou virgule. Chaînes canoniques à deux décimales transmises au serveur. |
| Tri | Seulement newest, price_asc et price_desc. Les libellés sont Plus récents, Prix croissant et Prix décroissant. |
| Réinitialisation | Effacement du texte, de la catégorie, des bornes et du curseur ; tri newest. |

L'ancien service catégories utilisait la proposition Page<CategoryDto>. Il est aligné sur CategoryList réellement renvoyé par categories.controller.ts et décrit par OpenAPI. Le mock renvoie le même format. Le schéma de recherche passe de la proposition historique 120 caractères à la borne 100 du contrat actuel. Aucune modification du backend ni dépendance n'a été ajoutée.

Les prix sont normalisés uniquement par opérations sur chaînes : 0,1 devient 0.10, 300 devient 300.00. Aucune valeur n'est arrondie. Signes, exposants, zéros non canoniques, plus de deux décimales et dépassement de borne sont refusés. Les comparaisons utilisent les centimes entiers déjà employés par le schéma du service. La validation locale évite les demandes incorrectes ; la validation et l'autorisation du serveur restent obligatoires.

Toutes les modifications sont regroupées après 350 ms sans nouvelle saisie, y compris lorsque plusieurs critères changent rapidement. Le minuteur précédent est annulé immédiatement. Dès une modification, le contrôleur annule la requête produit en cours, invalide sa génération, vide les anciennes cartes et remet le curseur à zéro. Aucun résultat ancien ne peut devenir le résultat de la recherche courante, même pendant l'attente ou si le transport ignore l'annulation. Pagination, reprise et rafraîchissement attendent une recherche valide appliquée.

Les champs et actions de filtre restent utilisables pendant les chargements. Les catégories ont leur propre chargement, erreur et bouton Réessayer les catégories ; leur échec ne bloque pas la recherche sans catégorie. La sélection s'ouvre dans une fenêtre avec une liste virtualisée et un bouton de fermeture. Les champs de prix utilisent le clavier décimal, les erreurs sont reliées aux champs et les tris annoncent leur état sélectionné.

Une recherche en erreur conserve les critères et propose une reprise explicite, sans minuterie de nouvelle tentative. Une recherche vide montre l'état vide existant. Le délai serveur conservé par le contrôleur et le transport ne peut pas être contourné en changeant ou réinitialisant les filtres. Son expiration réactive les actions sans relancer automatiquement une demande.

Les références officielles [TextInput React Native](https://reactnative.dev/docs/textinput) et [nettoyage des effets React](https://react.dev/reference/react/useEffect) ont été consultées pour la saisie contrôlée, le clavier et l'annulation du travail obsolète.

## Organisation et comportement

| Fichier mobile | Responsabilité |
|---|---|
| app/(public)/index.tsx | Branchement au service existant, accès publics et liens privés contrôlés. |
| src/features/catalogue/CatalogueList.tsx | FlatList native, états et actions de rafraîchissement/reprise. |
| src/features/catalogue/ProductCard.tsx | Carte accessible et destination produit validée. |
| src/features/catalogue/catalogueController.ts | Pagination, fusion, concurrence et annulation indépendantes de l'interface. |
| src/features/catalogue/useCatalogue.ts | Abonnement React et nettoyage au démontage ou changement de source. |
| src/features/catalogue/filters.ts | Normalisation décimale et validation des critères. |
| src/features/catalogue/useCatalogueFilters.ts | Regroupement des frappes, minuteurs et invalidation immédiate. |
| src/features/catalogue/CatalogueFilters.tsx | Champs accessibles, tris et sélection des catégories. |
| src/features/catalogue/useCategories.ts | Chargement indépendant des références et reprise explicite. |
| src/features/catalogue/useRetryRemaining.ts | Compte à rebours local, sans appel automatique. |

La FlatList n'est pas imbriquée dans la ScrollView de Screen. Les clés utilisent les UUID normalisés ; les cartes acceptent le retour à la ligne et la taille de police du système. Aucun calcul de hauteur fixe n'est imposé. La [documentation officielle FlatList](https://reactnative.dev/docs/flatlist) a été consultée pour la virtualisation, le rafraîchissement et le chargement en fin de liste.

Le premier chargement présente un indicateur. Une page vide initiale montre un état vide et permet de rafraîchir. Le défilement près de la fin charge la page suivante ; un bouton accessible permet aussi de la demander. Pendant cette opération, les cartes restent visibles avec un indicateur supplémentaire. La fin est affichée uniquement après une réponse valide sans curseur suivant.

Une seule requête logique est active par contrôleur. Les demandes concurrentes partagent son résultat. Le rafraîchissement annule une pagination en cours et repart sans curseur ; la liste précédente reste visible jusqu'au remplacement réussi. Chaque opération possède une génération : une réponse obsolète ne modifie jamais la liste, même si le transport ignore l'annulation. Le démontage et le remplacement du service invalident aussi les opérations en cours.

Les doublons sont éliminés dans chaque page et entre pages, sans changer l'ordre de la première occurrence. Le rafraîchissement remplace entièrement les anciennes pages. Une page ne contenant que des doublons suspend le chargement automatique ; le bouton de page suivante reste disponible. Un curseur identique ou cyclique est traité comme une réponse invalide et la page n'est pas ajoutée.

Une erreur initiale affiche une reprise explicite. Une erreur de pagination conserve les produits et le curseur ; Réessayer recharge uniquement la page en échec. Un rafraîchissement en échec garde les résultats précédents et l'indique. Les erreurs sont normalisées par le transport existant. Le délai Retry-After désactive la reprise avant l'échéance, y compris pour le geste de rafraîchissement. Aucun appel n'est automatiquement déclenché à l'expiration du délai.

La carte annonce le titre, le prix exact et le vendeur, avec rôle lien et indication du détail. Sa destination UUID est validée par les helpers de navigation existants. L'accès ouvre le détail public et le retour rejoint le catalogue. Le chargement du détail MOB-06 est maintenant implémenté côté mobile ; son endpoint réel et l'action contacter restent à intégrer.

## Vérifications

Les tests ciblent les états initial/vide, la page suivante, les doublons, les demandes concurrentes, l'échec de pagination et sa reprise, les rafraîchissements réussi/refusé, l'annulation, les réponses anciennes, les curseurs cycliques et les délais serveur. Les réponses malformées traversent le vrai service, Axios et Zod avec un adaptateur réseau fictif ; un prix numérique est refusé avant affichage. Le test de navigation ouvre une carte publique puis revient au catalogue sans connexion.

Lors de l'étape catalogue initiale, npm run typecheck, l'export Web (994 modules) et 220 tests dans 17 suites avaient réussi. Pour ce complément, les tests ajoutent filtres combinés sur le service mock existant, prix invalides, bornes, catégories, zéro résultat, changements rapides, réinitialisation, curseurs remis à zéro, réponses hors ordre, erreur puis reprise et démontage pendant la temporisation.

Vérifications exécutées depuis mobile/ pour ce complément : npm run typecheck réussit ; npm test réussit avec 253 tests dans 19 suites (33 nouveaux tests : 23 validation/contrôleur/service et 10 interface) ; npm run export:web -- --max-workers 2 réussit, avec 999 modules et Expo en mode hors ligne. Les contrôles d'encodage, d'espaces finaux et de 68 liens documentaires locaux réussissent. Aucune nouvelle dépendance ni modification de lockfile n'est nécessaire à cette étape.

Ces essais sont des simulations avec des produits fictifs et un environnement Jest Expo. Aucun parcours sur API produits réelle, appareil, émulateur ou lecteur d'écran natif n'est attesté. L'autorisation serveur reste obligatoire pour toute donnée privée.
