# Client Web Marketplace

Client React + TypeScript des parcours WEB-01 à WEB-10. Le mode local de démonstration reste activé par défaut ; le mode API utilise les contrats `/api/v1` du backend présent dans ce dépôt.

## Démarrage

```powershell
cd web
npm.cmd ci
npm.cmd run dev
```

`web/.env.example` décrit les options publiques de configuration. Pour utiliser l'API, copier le fichier en `.env.local`, régler `VITE_DEMO_MODE=false` et `VITE_API_BASE_URL` vers l'API. Ouvrir `http://localhost:5173` avec l'API locale `http://localhost:3000/api/v1` : ne pas mélanger `localhost` et `127.0.0.1`, car les cookies sont liés au nom d'hôte et à SameSite. Configurer exactement l'origine du Web dans CORS. HTTP n'est admis que sur le loopback, en développement ou avec l'option explicite `VITE_ALLOW_LOCAL_HTTP=true` du Compose local. Cette option est désactivée par défaut pour l'image compilée ; une livraison distante utilise HTTPS. Une variable `VITE_*` ne doit jamais contenir un secret.

## Parcours

- Authentification réelle par `/auth/register`, `/auth/login`, `/auth/refresh` et `/auth/logout`. Le token d'accès reste en mémoire ; le refresh est porté par le cookie HttpOnly du backend et les opérations de refresh/logout ajoutent le jeton CSRF.
- Catalogue API avec catégories, recherche, filtres de prix, tri, pagination par curseur et détail. Les recherches obsolètes sont annulées.
- Profil, nom public, annonces personnelles et mutations persistées. Le serveur fournit l'autorisation ; le client ne transmet ni propriétaire ni rôle. Les conflits de version et erreurs HTTP sont rendus sans exposer le corps interne.
- Conversations par REST, historique paginé et Socket.IO selon le contrat final d'Anas. Les événements entrants sont validés par Zod, les doublons sont filtrés par identifiant, et l'historique REST sert à rattraper les coupures. Un envoi non confirmé conserve son brouillon et sa clé d'idempotence.
- Assistant par `/assistant/chat`. Les réponses et produits associés sont validés puis affichés en texte, jamais interprétés comme HTML.
- `VITE_DEMO_MODE=true` conserve les écrans et les données fictives pour démonstration/captures ; ce mode n'est pas une preuve d'intégration serveur.

## Sécurité côté client

`src/services/api.ts` valide les DTO avec Zod, impose un délai de 10 secondes, relaie l'annulation, construit les chemins sous la base API autorisée, normalise les erreurs et regroupe les renouvellements concurrents après 401. Aucun jeton n'est placé dans `localStorage`, `sessionStorage` ou une URL. L'API doit toujours vérifier identité, propriétaire, participant et permissions ; les gardes React ne sont qu'une aide d'interface.

`src/services/realtime.ts` ouvre une socket sur l'origine API, au chemin `/socket.io`, avec le jeton seulement dans `auth.accessToken`. Les accusés sont validés contre la conversation, l'expéditeur, `clientMessageId` et le texte normalisé ; les erreurs conservent code, corrélation et délai 429. Après une nouvelle autorisation de room, `messageHistory.ts` reprend à la dernière séquence contiguë puis suit uniquement les curseurs opaques. Un trou empêche l'affichage d'une synchronisation réussie. La reconnexion est explicite ; un envoi non confirmé conserve son identifiant pour une reprise manuelle. Le serveur revérifie session et participation à chaque opération et livraison.

Les réponses privées tardives sont refusées après changement de session. Les vues de conversation et d'assistant sont isolées par compte. Le service IA partage la limite serveur de 8 000 points de code pour la question et son historique ; les tours récents complets sont conservés dans cette limite. `mode: mock` du fournisseur reste visible même quand l'API est réelle.

La commande racine `node backend/scripts/validate-mobile-local.mjs --team` teste les modules Web réels contre le backend et PostgreSQL temporaires. Son adaptateur de cookies sous Node ne valide ni un navigateur ni les attributs natifs des cookies. Voir `docs/integration-equipe.md` pour les preuves et limites.

## Vérification

Depuis `web/` : `npm.cmd run build`, `npm.cmd test` et `npm.cmd run security:audit`. Les captures d'interface se reproduisent avec `npm.cmd run evidence:capture` après lancement du serveur Vite. Les parcours qui exigent une base partagée et deux comptes doivent être validés sur l'environnement d'intégration de l'équipe.

Les scans Semgrep et Gitleaks actuellement archivés dans `docs/backend/evidence/` couvrent le backend, pas le nouveau client Web. Un scan client ciblé, une revue clavier/lecteur d'écran/zoom/contraste, ainsi qu'un DAST OWASP ZAP contre un backend de test restent à exécuter avant la validation finale.


## Serveur statique et captures locales

Le serveur de fichiers (`server.mjs`) applique une CSP et des en-t?tes navigateur. `API_ORIGIN` doit ?tre d?fini ? l?origine HTTPS exacte de l?API lors du d?ploiement ; sa valeur locale par d?faut est `http://localhost:3000` et doit correspondre ? `VITE_API_BASE_URL`. La terminaison TLS et HSTS rel?vent de l?infrastructure de d?ploiement.

Le script `npm run evidence:capture` ?crit dans un nouveau dossier de session sous `Hanane/captures/application/`, sans remplacer d?images existantes. Ses dimensions PNG sont en pixels et ne constituent pas une mesure du viewport CSS. Il ne cr?e pas de preuves de s?curit? ni de r?sultats de scan.
