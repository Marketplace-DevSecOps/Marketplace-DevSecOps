# Client Web Marketplace

Client React + TypeScript des parcours WEB-01 à WEB-10. Le mode local de démonstration reste activé par défaut ; le mode API utilise les contrats `/api/v1` du backend présent dans ce dépôt.

## Démarrage

```powershell
cd web
npm.cmd ci
npm.cmd run dev
```

Le serveur Vite est servi sur `http://localhost:5173`, l'origine exacte inscrite dans la liste CORS de développement du backend. Garder le même nom d'hôte dans le navigateur ; `127.0.0.1` est une origine différente et doit rester refusée par cette liste stricte.

`web/.env.example` décrit les deux options publiques de configuration. Pour utiliser l'API, copier le fichier en `.env.local`, régler `VITE_DEMO_MODE=false` et `VITE_API_BASE_URL` vers l'API. HTTP est admis uniquement sur localhost en développement ; un déploiement distant doit employer HTTPS. Une variable `VITE_*` ne doit jamais contenir un secret.

## Parcours

- Authentification réelle par `/auth/register`, `/auth/login`, `/auth/refresh` et `/auth/logout`. Le token d'accès reste en mémoire ; le refresh est porté par le cookie HttpOnly du backend et les opérations de refresh/logout ajoutent le jeton CSRF.
- Catalogue API avec catégories, recherche, filtres de prix, tri, pagination par curseur et détail. Les recherches obsolètes sont annulées.
- Profil, nom public, annonces personnelles et mutations persistées. Le serveur fournit l'autorisation ; le client ne transmet ni propriétaire ni rôle. Les conflits de version et erreurs HTTP sont rendus sans exposer le corps interne.
- Conversations par REST, historique paginé et Socket.IO selon le contrat final d'Anas. Les événements entrants sont validés par Zod, les doublons sont filtrés par identifiant, et l'historique REST sert à rattraper les coupures. Un envoi non confirmé conserve son brouillon et sa clé d'idempotence.
- Assistant par `/assistant/chat`. Les réponses et produits associés sont validés puis affichés en texte, jamais interprétés comme HTML.
- `VITE_DEMO_MODE=true` conserve les écrans et les données fictives pour démonstration/captures ; ce mode n'est pas une preuve d'intégration serveur.

## Sécurité côté client

`src/services/api.ts` valide les DTO avec Zod, impose un délai de 10 secondes, relaie l'annulation, construit les chemins sous la base API autorisée, normalise les erreurs et regroupe les renouvellements concurrents après 401. Aucun jeton n'est placé dans `localStorage`, `sessionStorage` ou une URL. L'API doit toujours vérifier identité, propriétaire, participant et permissions ; les gardes React ne sont qu'une aide d'interface.

`src/services/realtime.ts` ouvre une socket sur l'origine API, au chemin `/socket.io`, avec le token seulement dans `auth.accessToken`. Les accusés ont un schéma strict ; un message n'est accepté que si conversation, expéditeur, clé idempotente et texte normalisé correspondent à l'envoi. Les refus gardent leur code, leur référence de corrélation et le délai `429`. À la reconnexion, le client rejoint la conversation puis rattrape l'historique à partir de la dernière séquence locale contiguë. La reconnexion est explicite et les écritures ne sont pas rejouées automatiquement. Le serveur doit revérifier la session, l'origine et la participation pour chaque opération et livraison.

## Vérification

Depuis `web/` : `npm.cmd run build`, `npm.cmd test` et `npm.cmd run security:audit`. Les captures d'interface se reproduisent avec `npm.cmd run evidence:capture` après lancement du serveur Vite. Les parcours qui exigent une base partagée et deux comptes doivent être validés sur l'environnement d'intégration de l'équipe.

La CI ajoute le build Web, les tests avec couverture et `npm run security:audit` au job existant. Une pull request vers `develop` déclenche le workflow ; aucun résultat GitHub n'est revendiqué avant son exécution. Les scans Semgrep et Gitleaks actuellement archivés dans `docs/backend/evidence/` couvrent le backend, pas le client Web. Un scan Web ciblé, une revue clavier/lecteur d'écran/zoom/contraste, ainsi qu'un DAST OWASP ZAP contre un backend de test restent à exécuter avant la validation finale.
