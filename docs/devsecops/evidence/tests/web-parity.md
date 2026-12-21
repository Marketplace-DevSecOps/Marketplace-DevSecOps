# Vérification Web et backend du 21 décembre 2026

## Résultats locaux

Le 21/12 entre 12:14:30 et 12:15:41 UTC, le client Web compilé en mode API a été testé dans Microsoft Edge (Chromium, sans interface visible, bac à sable actif). L’API Express, le transport Socket.IO, les services mobiles et PostgreSQL 16 étaient réels. Le fournisseur assistant était simulé. Aucune modification distante. [Synthèse expurgée](web-parity.json).

- 8/8 scénarios [navigateur](../../../../web/integration/browser/shared-project.spec.ts) réussis, aucun ignoré. Catalogue, session, conversation avec les services mobiles, reprise après coupure, assistant simulé, changement de compte, validation du formulaire et cycle d’une annonce.
- 6/6 scénarios [services Web](../../../../web/integration/shared-backend.test.ts) et 27/27 contrôles backend de sécurité et de messagerie réussis. Les totaux correspondent à des suites distinctes.
- Dans web, npm run lint et npm run build réussis. npm test donne 104 tests réussis, dont les nouveaux cas de régression dans LiveRoutes.test.tsx, LiveMessages.test.tsx et App.test.tsx.

## Reproduction et limites

Depuis la racine, npm run test:browser lance la campagne avec les binaires locaux PostgreSQL (MARKETPLACE_PG_BIN) et Edge sous Windows. Ici, les binaires locaux étaient absents. Une copie temporaire du lanceur a remplacé uniquement le démarrage et l’arrêt du cluster local par un conteneur postgres:16-alpine jetable, exposé sur boucle locale avec port aléatoire. Les migrations, le serveur de test, les services et les assertions sont ceux du projet. Conteneur et copies temporaires retirés après exécution.

Les premières tentatives ont mis en évidence une recherche du cookie hors de son chemin autorisé, une navigation avant la fin du chargement de la fiche vendeur et un indicateur en ligne périmé après coupure. La campagne finale vérifie explicitement les attributs du cookie, la présence de l’action propriétaire et la récupération des messages.

Le mode démo est distinct. Il ne valide pas les identifiants auprès du serveur. Une connexion réelle utilise la politique du backend et un refus reste générique. L’inscription exige entre 12 et 128 caractères Unicode. Les contrôles de formulaires ne remplacent jamais la validation côté serveur.

Non exécutés dans cette campagne : transfert réel vers S3, appels Gemini payants, client mobile natif et validation de la nouvelle révision sur staging. Voir [le registre Web](../../../../web/docs/WEB_REMAINING_RISKS.md).
