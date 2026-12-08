# Matrice de suivi mobile et messagerie

Recette finale du 5 décembre 2026 : [statut individualisé MOB-01 à MOB-09 et MSG-01 à MSG-06, tests exécutés, preuves et actions restantes](recette-finale.md). Les tests backend réels, doubles mobiles et retour manuel Android sont séparés par portée ; aucune interopérabilité Web/mobile native n'est déclarée.

Démonstration du 4 décembre 2026, MOB-02/MOB-04/MOB-06/MSG-01 à MSG-05 : [lancement Expo Go local et recette USB](demo-mobile.md), parcours multi-écrans et reprise vérifiés avec doubles ; contrôles de configuration, types et compilation distincts. [Relevé expurgé](preuves/demo-mobile-validation.json). Aucun statut de validation native/API cible ou livraison n'est promu à partir de ces simulations.

Revue du 3 décembre 2026 : [sécurité mobile, contrôles disponibles et transmission à Abdelilah](revue-securite-mobile.md). Correctifs de configuration de livraison et dépendances, preuves expurgées et limites natives explicites ; STRIDE actualisé et Tier 1 sourcé avec correspondance à confirmer.

Interopérabilité MSG-04/MSG-05/MSG-06, 1er décembre 2026 : [huit scénarios croisés et travaux attendus de Hanane](interoperabilite-mobile-web.md), avec client de test Node, vecteurs partagés et [contrat final](protocole-messagerie-final.md). Le Web manque dans les sources consultées ; les tests simulés et le lanceur serveur ne valident aucune interface Web réelle. La campagne réelle depuis le terminal utilisateur réussit les huit cas sur PostgreSQL 16.16 ; les treize empreintes correspondent aux fichiers finaux, avec typage, lint et nettoyage réussis. Cela valide les probes de protocole, pas les interfaces Web/Expo.

MOB-08/MOB-09, 30 novembre 2026 : [résilience et accessibilité](resilience-accessibilite-mobile.md), délais réellement bornés, lectures suspendues/reprises, réponses obsolètes ignorées, nettoyage des listeners, quotas et clavier commun. Preuves automatisées avec doubles ; validation native et connexion HTTPS à l'environnement cible encore ouvertes. Les résultats par plateforme ne sont pas extrapolés depuis Jest ou l'export Web.

Campagne de sécurité du 30 novembre 2026 : [scénarios A/B/C, seuils réels, correction Socket.IO et preuves expurgées](campagne-securite-messagerie.md). La campagne réelle exécutée depuis le terminal Windows réussit ses 19 cas A/B/C sur PostgreSQL 16.16, avec typage, lint et nettoyage réussis ; les six empreintes des sources correspondent au dépôt. Les 24 tests du composant avec doubles restent comptés séparément. Le rapport JSON expurgé conserve les résultats individuels et les points restant à traiter avec Mohamed sont documentés.

Étape conversation/reprise : MSG-02 et MSG-03 disposent du détail, de la pagination REST et des envois réconciliés ; MSG-05 dispose du rattrapage depuis le dernier numéro contigu après nouvelle entrée autorisée, avec aléa, fusion et déduplication. [Preuves et limites Windows](reprise-messagerie-mobile.md). Les essais mobiles restent en simulation ; transactions/révocation réelles et appareils restent à valider. Les mentions ci-dessous sont des relevés historiques.

Étape Socket.IO mobile : MSG-04 possède le [gestionnaire relié à la session](socket-mobile.md), les abonnements de focus, les états de transport, une réauthentification par nouvelle connexion et le nettoyage à la déconnexion/changement de compte. Les tests utilisent des doubles et ne valident pas une révocation serveur réelle. La lecture de develop 840f861 constate les services et le montage serveur désormais livrés ; les constats d'absence ci-dessous restent historiques. MSG-02/MSG-03, la reprise de MSG-05 et les plateformes natives restent à traiter côté mobile ; une socket connectée n'est pas un historique synchronisé.

Étape conversations du 30 novembre 2026 : MSG-01 dispose maintenant du contact depuis le produit, de la création/retrouvaille via le service et de la liste paginée privée. Les [preuves mobiles et limites](conversations-mobile.md) couvrent les appuis concurrents, DTO stricts, aperçus permis, erreurs, reprise et nettoyage A/B. Le format OpenAPI est accepté en réel mais les routes restent absentes ; l'unicité transactionnelle, les autorisations serveur et les parcours réels restent à valider. MSG-02/MSG-03 et le détail de conversation restent à implémenter côté mobile. La matrice initiale ci-dessous reste historique.

Étape transport Socket.IO : [module injectable et tests dédiés](couche-socketio.md), avec 18 tests de transport réussis et lint ciblé valide. Le handshake, les handlers et le filtrage des destinataires sont réalisés ; les services métier partagés restent à injecter et le bootstrap applicatif reste sans Socket.IO. Les garanties PostgreSQL, quotas communs et révocation réelle ne sont pas déclarées validées par ces doubles.

Audit messagerie du 30 novembre 2026 : l'intégration réelle de MSG-01 à MSG-06 reste bloquée par les services conversations/messages et le transport Socket.IO absents à 00d5f295. Les schémas SQL et les mécanismes de session existants ne valident pas ces fonctions. Les écarts D-01 à D-05 et scénarios INT-MSG-01 à INT-MSG-16 sont consignés dans le [document de livraison pour Mohamed](integration-messagerie-backend-mohamed.md). Aucun test de messagerie contre un backend réel n'est déclaré réussi.

Étape détail et profil du 30 novembre 2026 : MOB-06 dispose du détail public, états d'indisponibilité et contact explicitement en attente ; MOB-07 dispose de la lecture et modification du nom public avec brouillon, erreurs et isolation A/B. Les [preuves et limites](produit-profil-mobile.md) restent en simulation. L'accès à la déconnexion et l'effacement des anciens écrans restent raccordés à MOB-02/MOB-03. La matrice initiale ci-dessous reste historique.

Complément filtres du 30 novembre 2026 : MOB-05 dispose de critères combinables, recherche temporisée, catégories du service, comparaisons monétaires exactes, tri autorisé, remise à zéro des curseurs et contrôle des réponses obsolètes. Les tests et limites sont décrits dans [catalogue-mobile.md](catalogue-mobile.md). La validation de l'API produits réelle et des plateformes natives reste à effectuer.

Étape catalogue du 30 novembre 2026 : MOB-04 possède une liste virtualisée, des cartes accessibles et des tests de pagination, dédoublonnage, rafraîchissement, annulation et réponse invalide, décrits dans [catalogue-mobile.md](catalogue-mobile.md). La route réelle produits reste à intégrer. Le lien MOB-06 rejoint le détail provisoire ; son rendu métier reste à réaliser. La matrice initiale ci-dessous reste historique.

Étape navigation : MOB-03 possède des tests de visiteur, liens produits, restauration, expiration, retour contrôlé, déconnexion et changement de compte, détaillés dans [navigation-mobile.md](navigation-mobile.md). Les essais natifs et les autorisations serveur restent à valider. La matrice initiale reste historique.

Étape formulaires : MOB-01 et le formulaire de MOB-02 sont réalisés avec validation, erreurs accessibles, quotas et navigation après succès. Les preuves de logique et d’interaction sont [validées en simulation](formulaires-auth-mobile.md). Les parcours serveur et natifs restent à valider ; les lignes de la matrice initiale sont conservées comme historique.

Étape session du 29 novembre 2026 : MOB-02, la fermeture des routes de MOB-03 et la séparation A/B de MOB-07 disposent maintenant de tests de logique et de navigation en simulation, détaillés dans [session-mobile.md](session-mobile.md). La validation de la révocation réelle, du stockage Android/iOS et des parcours complets reste à obtenir. La matrice initiale est conservée comme historique.

Étape client REST : les transports, validations et services ont des [preuves unitaires et en simulation](client-api-mobile.md). Ils ne valident pas les routes métier réelles, les fonctionnalités d’écran complètes, SecureStore ou Socket.IO. Les états initiaux de la matrice ci-dessous restent historiques.

Mise à jour : le [socle mobile](socle-mobile.md) apporte une réalisation partielle de MOB-03, MOB-08 et MOB-09. Les preuves limitées à cette étape sont consignées dans ce relevé ; elles ne valident pas les scénarios métier complets de la matrice initiale ci-dessous. MOB-01/MOB-02, les données du catalogue/profil et MSG-01 à MSG-06 restent à implémenter.

Références fonctionnelles conservées du [cahier Anas](../responsibilities/Anas_HALLOUMI.md). État initial au 25 novembre 2026 : **Prévu** pour chacune des quinze fonctionnalités et pour leurs preuves. L'[architecture](architecture.md) définit les chemins futurs. Les tests et artefacts ci-dessous sont des livrables attendus, sans fichier de résultat créé à cette étape.

## Statuts et preuves

| Statut | Condition de passage |
|---|---|
| Prévu | Conception ou scénario défini, aucune réalisation fonctionnelle validée. |
| Implémenté | Code identifié par commit et revue, preuve d'exécution encore à établir. |
| Validé en simulation | Test exécuté avec doubles/fixtures, périmètre de preuve précisé. La validation réelle reste à obtenir. |
| Validé réellement | Résultat reproductible contre les services réels requis et sur la plateforme revendiquée. Critères nominaux et négatifs réussis. |
| Bloqué | Dépendance précise identifiée, dernier résultat et action attendue renseignés. |

Pour chaque exécution, enregistrer référence MOB/MSG ou STR, commit, cas et données fictives, mode simulation ou intégration réelle, OS/appareil/émulateur, versions et type de build, état initial, conditions réseau, étapes, attendu, observé, résultat et lien vers preuve expurgée. Une preuve backend identifie aussi la migration et la base de test isolée. Pour un contrôle effectué uniquement par lecture de code, utiliser la mention « constat statique » avec fichier et révision.

Les tests unitaires réels de logique peuvent valider leur périmètre propre. Les mocks d'API ne valident pas permissions, transactions ou stockage natif. Une validation Android est rattachée à Android. Les cases iOS et navigateur demeurent prévues tant qu'aucune exécution appropriée n'est enregistrée. Abdelilah reçoit les commandes et rapports disponibles pour l'intégration future à sa pipeline.

## Mobile

Les suffixes `N` et `E` désignent un cas nominal et un cas d'erreur futurs, sans imposer l'organisation des fichiers de tests.

| Référence | Implémentation future et dépendance | Tests nominaux et négatifs prévus | Preuve attendue | État implémentation | État preuve |
|---|---|---|---|---|---|
| MOB-01 Inscription | `register.tsx`, formulaire auth, `auth.ts`, schémas. Mohamed fournit register et quota commun. | MOB-01-N, compte fictif créé puis login. MOB-01-E, champs invalides, rôle injecté, doublon concurrent, double soumission. | Tests formulaire et intégration register, requêtes/réponses expurgées. | Prévu | Prévu |
| MOB-02 Connexion et session | `SessionProvider`, `session.ts`, `secureStorage.ts`, `http.ts`. Dépend des variantes mobiles de Mohamed. | MOB-02-N, login, relance, rotation, logout. MOB-02-E, 401 concurrents, refresh rejoué/révoqué, réponse perdue, stockage en erreur, logout pendant refresh, A puis B. STR-S01/T02/I02. | Tests session, intégration serveur, inspection stockage et résultat de révocation par plateforme. | Prévu | Prévu |
| MOB-03 Navigation | Layouts, routes et garde, intention produit contrôlée. Origines entrantes et plateforme à décider. | MOB-03-N, produit puis connexion puis contact. MOB-03-E, UUID/lien invalide, chargement initial et retour après logout sans donnée privée. STR-S02. | Tests de navigation et parcours natif avec historique de retour. | Prévu | Prévu |
| MOB-04 Catalogue | `useProducts`, liste virtualisée, `products.ts`, DTO existant et `Page<T>`. Route produits de Mohamed. | MOB-04-N, charger/rafraîchir/atteindre fin de liste. MOB-04-E, page vide, doublons, page en erreur et annulation. | Tests de service et écran, pagination sur API réelle. | Prévu | Prévu |
| MOB-05 Recherche et filtres | `useProducts`, `useCategories`, client HTTP. Noms et tris proposés à revoir avec Mohamed/Hanane. | MOB-05-N, filtres combinés et curseur réinitialisé. MOB-05-E, min supérieur au max, prix invalide, réponse ancienne arrivée en dernier. | Tests des filtres et intégration ordonnée sur jeu fictif connu. | Prévu | Prévu |
| MOB-06 Détail produit | `products/[id].tsx`, `useProduct`, rendu texte et action contacter. API détail et conversation. | MOB-06-N, DTO public/prix en chaîne et contact. MOB-06-E, retiré/absent, DTO malformé, HTML et URL non exécutés. STR-I03. | Tests du DTO et de l'écran, intégration et revue des champs publics. | Prévu | Prévu |
| MOB-07 Profil | `profile.tsx`, `useProfile`, service profil et nettoyage session. Routes me de Mohamed. | MOB-07-N, lecture et changement nom public. MOB-07-E, rôle/courriel injectés, panne PATCH, réponse de A après login B. STR-T02/E01. | Tests du service et parcours A/B, contrôle des caches et données affichées. | Prévu | Prévu |
| MOB-08 Réseau et états | `AsyncState`, `ConnectionStatus`, cycle de vie, annulation et politiques de reprise. | MOB-08-N, nouvelle tentative explicite et retour au premier plan. MOB-08-E, mode avion, timeout, 429, refus TLS cible et absence de répétition automatique de mutation. STR-D02. | Tests des services et essais réseau sur appareil, compte des requêtes et limites observées. | Prévu | Prévu |
| MOB-09 Ergonomie | Champs, cartes, listes et saisie, labels, clavier et polices adaptables. Plateforme et orientation à retenir. | MOB-09-N, parcours complet avec grande police et aide d'accessibilité. MOB-09-E, clavier masquant saisie, texte long, retour/focus et erreur annoncée. | Grille manuelle par appareil, captures fictives expurgées et corrections recontrôlées. | Prévu | Prévu |

## Messagerie

| Référence | Implémentation future et dépendance | Tests nominaux et négatifs prévus | Preuve attendue | État implémentation | État preuve |
|---|---|---|---|---|---|
| MSG-01 Créer et lister | `useConversations`, `conversations.ts`, liste mobile. Service transactionnel de Mohamed et tri à valider avec Hanane. | MSG-01-N, créer/retrouver et lister ses conversations. MSG-01-E, création concurrente, propre produit, retiré, compte C et admin tiers. | Tests API sur PostgreSQL réel, unicité et liste filtrée, parcours mobile. | Prévu | Prévu |
| MSG-02 Historique | `useConversation`, `sync.ts`, `messageState.ts`, pagination REST. Historique serveur et curseurs de Mohamed. | MSG-02-N, pages croissantes fusionnées avec événements. MSG-02-E, curseur invalide/inter-conversation, arrivée hors ordre, trou, contenu contradictoire, tiers. | Comparaison ids/seq affichés avec messages persistés autorisés. | Prévu | Prévu |
| MSG-03 Envoyer et recevoir | Saisie, état des envois, `client.ts`, secours REST, service unique Message avec Mohamed. Hanane pour échanges croisés. | MSG-03-N, mobile vers Web et inverse. MSG-03-E, doublon REST/socket, même clé autre texte/conversation, concurrence, commit sans accusé et rollback. STR-T01/R01. | Un seul message en base, mêmes id/seq/date sur renvoi, refus et rendu unique des deux clients. | Prévu | Prévu |
| MSG-04 Rooms et sessions | `client.ts`, génération de session, join/leave, auth et destinataires contrôlés côté serveur. | MSG-04-N, ouvrir/quitter/changer de conversation. MSG-04-E, tiers C, room libre injectée, socket expirée/révoquée, A puis B et réponse tardive. STR-I01/E02. | Tests REST/socket réels et preuve d'absence de réception chez tiers/révoqué. | Prévu | Prévu |
| MSG-05 Reconnexion | `sync.ts`, repère contigu, reprise REST, cycle de vie et budgets de tentatives. | MSG-05-N, reconnecter/réautoriser/rattraper. MSG-05-E, trou sans coupure visible, perte d'événement après commit, background, rafale de déclencheurs, débordement tampon et panne prolongée. | Historique égal au jeu persisté autorisé, mesures de tentatives et test natif de cycle de vie. | Prévu | Prévu |
| MSG-06 Validation et limites | Schémas mobile/serveur, normalisation commune, tailles et quotas REST/socket. Seuils Mohamed/Hanane à approuver. | MSG-06-N, texte limite valide. MSG-06-E, vide après normalisation, Unicode et 8 Kio dépassés, champs inconnus, quota partagé et budget conversation. STR-D01. | Tests de bornes et charge contrôlée, erreurs/attentes cohérentes et absence de boucle. | Prévu | Prévu |

## Éléments déjà constatés et limites de la preuve

| Support présent dans le dépôt | Constat disponible | Portée pour les lignes ci-dessus |
|---|---|---|
| [DTO publics](../../backend/src/contracts/dto.ts), [erreurs](../../backend/src/contracts/errors.ts), [pagination](../../backend/src/contracts/pagination.ts) | Définitions présentes par lecture à `bf5faa6`. | Support de contrat pour MOB-04 à MOB-06 et futures listes. Aucune validation d'écran ou de route métier. |
| [Schéma Prisma](../../backend/prisma/schema.prisma) et [migration](../../backend/prisma/migrations/20261124171536_init/migration.sql) | Champs et contraintes présents par lecture. | Support de MSG-01 à MSG-03. Migration appliquée, transactions et concurrence non validées à cette étape. |
| [Tests backend](../../backend/tests) | Fichiers de tests présents dans le dépôt. | Aucun résultat d'exécution nouvellement constaté. Aucune ligne MOB/MSG promue sur cette base. |
| [Contrats](README.md) et diagrammes de ce dossier | Livrables documentaires disponibles. | Préparent les implémentations et scénarios. Aucun statut fonctionnel promu. |

Pour la première validation native, Android nécessite un appareil ou émulateur utilisable. L'analyse initiale avait détecté SDK/ADB mais aucun AVD listé, et le moteur Docker était indisponible. Ces constats devront être revérifiés au démarrage de l'implémentation. La disponibilité d'outils ne constitue pas une preuve de parcours mobile. La validation iOS et le comportement SecureStore par OS restent prévus.
