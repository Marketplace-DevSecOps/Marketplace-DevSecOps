# Documentation mobile et messagerie — Anas

Cartographie OWASP Mobile Top 10 (2024) : [docs/mobile/owasp-mobile-top10-2024.md](../mobile/owasp-mobile-top10-2024.md).

Actualisation du 18 décembre 2026 : [corrections, contrôles relancés, état des essais réels et actions restantes](finalisation-mission.md). Le Web est désormais présent ; les constats historiques ci-dessous restent datés. Aucune validation native ou interopérabilité des interfaces n’est ajoutée sans preuve.


Recette finale du 5 décembre 2026 : [matrice MOB-01 à MOB-09 / MSG-01 à MSG-06, guide, résultats, limites, transmissions et soutenance](recette-finale.md). Elle confronte les preuves présentes au [cahier Anas](../responsibilities/Anas_HALLOUMI.md). Le testeur rapporte le parcours Android Expo Go fictif réussi ; campagnes PostgreSQL réelles, essais simulés et interopérabilité UI sont distingués sans extrapolation.

Démonstration du 4 décembre 2026 : [mode local Expo Go, procédure Android USB et recette](demo-mobile.md). Les scripts contrôlent les variables publiques et le démarrage local, sans cloud ni publication. Le parcours intégré est testé avec doubles explicites ; [preuves et limites par plateforme](preuves/demo-mobile-validation.json), sans extrapolation à SecureStore natif, à un APK ou à une API cible absente.

Revue du 3 décembre 2026 : [sécurité mobile, contrôles disponibles et transmission à Abdelilah](revue-securite-mobile.md). Correctifs de configuration de livraison et dépendances, preuves expurgées et limites natives explicites ; STRIDE actualisé et Tier 1 sourcé avec correspondance à confirmer.

Interopérabilité du 1er décembre 2026 : [sources Web inspectées, client de test minimal, huit scénarios et liste pour Hanane](interoperabilite-mobile-web.md). Le [contrat final des événements et de reprise](protocole-messagerie-final.md) décrit le serveur actuel. Aucune application Web n'est publiée dans les branches consultées : l'interopérabilité réelle des deux interfaces reste non validée. Les preuves distinguent tests avec doubles et campagne PostgreSQL. La campagne réelle depuis le terminal utilisateur réussit les huit cas sur PostgreSQL 16.16 ; les treize empreintes correspondent aux fichiers finaux, avec typage, lint et nettoyage réussis. Cela valide les probes de protocole, pas les interfaces Web/Expo.

Résilience et accessibilité du 30 novembre 2026 : [corrections réseau, cycle de vie, stockage et clavier ; matrice de vérification](resilience-accessibilite-mobile.md). Les essais automatiques sous Windows simulent réseau, événements système et stockage. Aucun appareil Android, AVD ou simulateur iOS n'est disponible ; grande police, clavier natif, lecteurs d'écran, fermeture forcée et API cible HTTPS restent à vérifier sur les plateformes concernées.

Campagne de sécurité du 30 novembre 2026 : [scénarios A/B/C, seuils réels, correction Socket.IO et preuves expurgées](campagne-securite-messagerie.md). La campagne réelle exécutée depuis le terminal Windows réussit ses 19 cas A/B/C sur PostgreSQL 16.16, avec typage, lint et nettoyage réussis ; les six empreintes des sources correspondent au dépôt. Les 24 tests du composant avec doubles restent comptés séparément. Le rapport JSON expurgé conserve les résultats individuels et les points restant à traiter avec Mohamed sont documentés.

Étape conversation et reprise du 30 novembre 2026 : [écran, envois et rattrapage fonctionnel](reprise-messagerie-mobile.md). Le détail est reconstruit sous Windows : historique REST paginé, fusion canonique, brouillon mémoire, identifiant stable, reprise depuis le dernier numéro contigu après un nouveau join autorisé et nettoyage A/B. Le serveur existe ; les constats plus anciens ci-dessous sont historiques. Les preuves mobiles restent simulées, avec transport serveur local testé par ses doubles ; aucune validation PostgreSQL ou native ajoutée.

Étape Socket.IO mobile du 30 novembre 2026 : [gestionnaire partagé, session, rooms et cycle de vie](socket-mobile.md). Le serveur distant a évolué à develop 840f861 : services conversations/messages et montage Socket.IO désormais présents, DTO buyer/seller/lastMessage livré et consommé par le mobile. Les mentions de services absents et de DTO provisoire dans les relevés antérieurs ci-dessous décrivent leurs révisions historiques. Les nouveaux tests restent en simulation ; reprise fonctionnelle, parcours avec base réelle et essais natifs restent à réaliser.

Étape contact et conversations du 30 novembre 2026 : [contact produit, création/retrouvaille et liste paginée du compte](conversations-mobile.md), avec corps limité à productId, états de reprise, contrôle des réponses et nettoyage A/B. Le DTO réel role/counterpart est désormais accepté sans inventer un aperçu absent ; l'ancien DTO avec dernier message reste limité au mock. Les routes REST manquent toujours à develop 40f10ef ; la validation des parcours reste en simulation. Le détail de conversation reste provisoire.

Couche transport du 30 novembre 2026 : [adaptateur Socket.IO et blocages de montage](couche-socketio.md), authentification déléguée, join/leave/send, accusés, publication après commit et vérification des destinataires. Les services métier restent manquants : le transport est testé avec des doubles et n'est pas monté dans le serveur applicatif.

Audit backend messagerie du 30 novembre 2026 : [constats, écarts de contrat et livraison attendue de Mohamed](integration-messagerie-backend-mohamed.md), à develop 00d5f295. Les tables, l'authentification et le hook de révocation sont présents ; les services conversations/messages et Socket.IO restent absents. Le document précise les décisions de DTO/statut, les contraintes transactionnelles et 16 scénarios d'acceptation réels à livrer. Cette étape est documentaire, sans validation serveur simulée.

Étape détail et profil du 30 novembre 2026 : [produit public, profil courant et déconnexion](produit-profil-mobile.md), avec nom public seul modifiable, saisie conservée après erreur et nettoyage des réponses/brouillons du compte précédent. Le contact a ensuite été raccordé dans l'étape conversations ci-dessus. Les preuves sont en simulation.

Complément filtres du 30 novembre 2026 : le [catalogue](catalogue-mobile.md) comporte recherche temporisée, catégories du service, prix minimum/maximum, tri, réinitialisation et annulation des recherches anciennes. Le service catégories consomme désormais le format réel borné { items } ; la recherche respecte les 100 caractères prévus par OpenAPI. Les propositions initiales sont précisées dans [rest-mobile.md](rest-mobile.md).

Étape catalogue du 30 novembre 2026 : [liste publique virtualisée et pagination](catalogue-mobile.md), prix décimaux conservés, rafraîchissement, erreurs, dédoublonnage et réponses obsolètes. La route serveur produits reste à intégrer ; les essais utilisent des données fictives. Le lien ouvre le détail provisoire existant.

Étape navigation : [accès publics/privés, intentions et liens entrants](navigation-mobile.md), avec restauration, expiration et déconnexion. Les protections de navigation sont ergonomiques et ne remplacent jamais l’autorisation serveur.

Étape formulaires : [inscription et connexion mobiles](formulaires-auth-mobile.md), règles serveur vérifiées, erreurs accessibles, quotas, adaptation des DTO d’authentification et preuves en simulation. Ce relevé décrit l’état courant du compte ; les constats initiaux ci-dessous restent historiques.

Mise à jour du 29 novembre 2026 : la [session mobile](session-mobile.md) raccorde connexion, SecureStore, restauration, rotation, reprise GET contrôlée et déconnexion. Les tests de logique utilisent des doubles ; la révocation serveur et le stockage sur appareil ne sont pas validés. Les constats initiaux ci-dessous restent historiques.

Étape client REST : le [client API mobile](client-api-mobile.md) ajoute Axios, les six services, les schémas de réponse et le mode mock explicite. Ce relevé contient les commandes, les résultats de tests et les contraintes réseau du poste ; les contrats ci-dessous restent inchangés.

Mise à jour du socle : l’application `mobile/` existe désormais. Le [relevé du socle mobile](socle-mobile.md) décrit son périmètre, ses versions et les vérifications réellement exécutées. Les constats ci-dessous décrivent la révision documentaire initiale et restent historiques pour la présence du mobile. Les contrats métier demeurent des propositions à intégrer.

Révision documentaire du 25 novembre 2026, sur le code local au commit `bf5faa6`.

## Statut et lecture

Ce dossier définit une cible d'intégration. Aucun endpoint métier présenté ici n'est disponible dans le routeur actuel. Seul `GET /api/v1/health` y est monté. Aucun essai réseau, test mobile ou test de messagerie n'est attesté par ces documents. Les exemples sont fictifs et les marqueurs entre chevrons remplacent des secrets, sans être des valeurs utilisables.

| Mention | Signification |
|---|---|
| Existant | Définition ou comportement présent dans les fichiers du dépôt, constaté par lecture. L'exécution reste à vérifier. |
| Cible conservée | Orientation concordante des cahiers des charges, à implémenter. Elle ne constitue pas une validation collective des détails du protocole. |
| Proposition | Choix précis introduit ici, à valider avec les propriétaires indiqués avant intégration. |

- [Contrat REST mobile](rest-mobile.md) couvre compte, sessions, profil, consultation, conversations et messages.
- [Contrat Socket.IO et reprise](messagerie-temps-reel.md) couvre authentification, événements, accusés, idempotence et synchronisation.
- [Architecture prévue](architecture.md) décrit navigation Expo, couches mobiles, session, transports et état des messages.
- [Diagrammes de flux](flux.md) illustrent connexion/rotation, conversation/envoi et reconnexion/rattrapage.
- [Registre STRIDE](stride.md) relie actifs et frontières aux scénarios, protections, propriétaires, tests et risques restants.
- [Matrice de suivi](suivi.md) prépare les implémentations et preuves MOB-01 à MOB-09 et MSG-01 à MSG-06.

## Références réutilisées

| Source | Éléments conservés |
|---|---|
| [Conventions API](../backend/api-conventions.md) | Erreurs, confidentialité par 404, DTO à liste blanche, prix en chaîne, dates UTC, pagination. |
| [DTO existants](../../backend/src/contracts/dto.ts) | `CategoryDto`, `PublicSellerDto`, `ProductDto` sans ajout de champ. |
| [Pagination existante](../../backend/src/contracts/pagination.ts) | `Page<T>`, limite 20/100, curseur base64url canonique de 512 caractères maximum. |
| [Catalogue d'erreurs](../../backend/src/contracts/errors.ts) | Codes et statuts HTTP stables, structure `ErrorBody`. |
| [Schéma Prisma](../../backend/prisma/schema.prisma) et [migration initiale](../../backend/prisma/migrations/20261124171536_init/migration.sql) | Champs, tailles, uniques et contraintes SQL existants. Leur présence ne prouve pas leur application sur une base. |
| [Routeur](../../backend/src/app/routes.ts) | État réel des routes montées. |
| [Cahier Anas](../responsibilities/Anas_HALLOUMI.md) | Mobile, protocole, reprise et scénarios. |
| [Cahier Mohamed](../responsibilities/Khanfaf_ELKHANFAF.md) et [plan backend](../plan/ELKHANFAF_phases.md) | Services, sessions, persistance, autorisations et intégration serveur. |
| [Cahier Hanane](../responsibilities/Hannane_ELFADIL.md) | Consommation commune REST/Socket.IO et interface Web. |

Les cahiers sont conservés. Cette documentation complète leur contrat sans modifier les responsabilités. Les futures définitions exécutables et OpenAPI devront être alignées avec Mohamed pour conserver une source commune.

## Disponibilité constatée

| Élément | État local |
|---|---|
| Health et infrastructure d'erreur/validation | Code présent. |
| DTO publics, pagination, tables de compte et de messagerie | Définitions présentes. |
| Inscription, sessions mobiles, profil | Routes et services absents. |
| Produits, catégories, conversations, messages | Routes et services absents, malgré les modèles Prisma. |
| Socket.IO, schémas exécutables des événements | Absents. |
| Application mobile et interface Web | Dossiers absents. |

## Décisions à valider

Tous les statuts HTTP de succès, nouveaux DTO et formats de requête détaillés dans les deux contrats sont des propositions. Les éléments existants explicitement référencés restent la base.

| Décision | Proposition documentée | Validation attendue |
|---|---|---|
| Compte et profil | Inscription sans ouverture de session, DTO courant minimal, modification du nom public seul, bornes du mot de passe. | Mohamed, puis Hanane pour le compte commun. |
| Sessions mobiles | Réponse avec expirations explicites, rotation stricte, expiration absolue de famille, logout idempotent de la famille courante. | Mohamed. Cibles 10 min/7 jours et gestion de la réponse de refresh perdue à confirmer. |
| Catalogue | Noms des filtres, tris, recherche littérale, catégories paginées. | Mohamed et Hanane. |
| Produit public | Conserver exactement `ProductDto`, sans `status`, `version` ni images. | Hanane prévoit un état de publication dans son cahier. Aligner son besoin sur le DTO existant avant tout ajout. |
| Conversation | DTO privé minimal avec produit référencé et dernier message, liste stable par date de création. | Mohamed et Hanane, notamment le tri souhaité pour la liste. |
| Annonce retirée | Refuser la création/retrouvaille via produit retiré. Historique existant accessible et nouveaux messages autorisés aux participants actifs dans la durée de rétention convenue. | Mohamed et équipe. Politique de rétention et suppression de compte à décider avant livraison. |
| Historique | Parcours croissant par `seq`, depuis 0 ou un dernier numéro contigu connu, sans pagination arrière initiale. | Mohamed et Hanane pour le volume et l'ergonomie. |
| Envois | UUID v4 client, normalisation de texte, enveloppe 8 Kio, quota commun REST/socket. | Mohamed et Hanane. 2 000 caractères présents en base, comptage et seuils de transport à confirmer. |
| Socket.IO | Namespace `/`, chemin `/socket.io`, `auth.accessToken`, accusés `ok/data` et `ok/error`. | Mohamed et Hanane, y compris refus de handshake et expiration d'une socket ouverte. |

## Vérification des étapes documentaires et suite

Les étapes de contrats et d'architecture portent uniquement sur `docs/anas/`. La vérification documentaire couvre 41 liens locaux résolus, 24 exemples JSON analysables, l'encodage UTF-8, les clôtures de blocs et l'absence d'espaces finaux dans ce dossier. Un contrôle structurel vérifie les trois blocs Mermaid, leurs participants et leurs branches. Le rendu et l'analyse par un moteur Mermaid n'ont pas été exécutés, aucun moteur local n'ayant été détecté dans les emplacements vérifiés.

La matrice comprend les 15 références attendues, toutes avec implémentation et preuve au statut Prévu. Le registre STRIDE comprend 13 menaces et leurs tests futurs. Les empreintes des deux contrats et du cahier Anas ont été comparées avant et après cette étape d'architecture, sans changement. Le contrôle Git global relève toujours un espace final dans la modification préexistante du cahier Anas.

Les scénarios décrits sont des critères futurs à exécuter. Des réponses simulées pourront servir aux écrans en étant signalées comme telles. La validation d'intégration exigera les services réels et PostgreSQL de test. La prochaine étape proposée est la revue des décisions, de l'architecture et des risques avec Mohamed et Hanane, puis les schémas exécutables partagés et le socle Expo lors d'une étape d'implémentation autorisée.
