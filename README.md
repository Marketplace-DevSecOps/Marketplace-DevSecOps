# Marketplace DevSecOps

Un backend partagé, deux clients et un module IA côté serveur. Il n'y a pas de `package.json` racine : les trois applications gardent leurs dépendances et lockfiles npm séparés.

| Partie | Responsable | Point de liaison |
|---|---|---|
| API, PostgreSQL et autorisations | Mohamed | `backend/src/contracts/openapi.yaml`, services métier partagés REST/Socket.IO |
| Web | Hanane | `web/src/services/api.ts`, `web/src/services/realtime.ts` |
| Mobile et messagerie | Anas | `mobile/src/services/`, contrôleurs de session et conversation |
| Assistant IA et DevSecOps | Abdelilah | `backend/src/modules/assistant/`, `.github/workflows/` |

## Installer sans mélanger les versions React

Node 24 selon les `engines` du dépôt. Depuis la racine :

```powershell
npm --prefix backend ci
npm --prefix web ci --ignore-scripts
npm --prefix mobile ci --ignore-scripts
```

Le `postinstall` backend génère le client Prisma. Aucun workspace npm racine n'est ajouté : Web et mobile utilisent leurs versions React respectives. Les secrets restent dans les fichiers `.env` ignorés. Ne pas copier de clé Gemini, mot de passe ou jeton dans `VITE_*` / `EXPO_PUBLIC_*`.

## Lancer ensemble

Voir [le guide Compose](docs/devsecops/compose-apps.md) pour l'environnement local et l'ordre des migrations. Le backend expose `/api/v1` et Socket.IO sur `/socket.io`, sur le même serveur. Le Web local écoute sur 5173 ; Expo sur 8081. Les ports de ce Compose sont liés au loopback uniquement. Ce fichier sert au développement local, pas au déploiement de livraison.

Pour lancer les clients hors conteneur après préparation de l'API :

```powershell
npm --prefix web run dev
# Dans un autre terminal :
npm --prefix mobile start
```

Web : copier `web/.env.example` en `web/.env.local`, définir `VITE_DEMO_MODE=false` et `VITE_API_BASE_URL` vers l'API réellement démarrée. Mobile : copier `mobile/.env.example` en `mobile/.env.local`, sélectionner `EXPO_PUBLIC_API_MODE=real` et la même API accessible depuis l'appareil. Reprendre les contraintes réseau dans [le guide mobile](mobile/README.md). `localhost` sur téléphone désigne le téléphone ; utiliser le guide ADB pour une redirection USB ou une URL HTTPS de test joignable. Aucun jeton n'est ajouté à l'URL Socket.IO.

Les sessions Web utilisent un cookie de renouvellement HttpOnly/Secure + CSRF et un jeton d'accès en mémoire. Le mobile utilise SecureStore pour le renouvellement et la mémoire pour l'accès. Ne pas transposer le stockage d'un client à l'autre.

Le mode de l'API et celui du fournisseur IA sont indépendants : une API réelle peut répondre `mode: mock` pour l'assistant. Les deux interfaces affichent alors explicitement la simulation. Un fournisseur distant exige une configuration serveur privée et n'est pas appelé par la campagne locale.

## Vérifier les trois parties

```powershell
npm --prefix backend run typecheck
npm --prefix backend run build
# Tests unitaires sans réinitialiser de base existante :
node backend/node_modules/vitest/vitest.mjs run --root backend --config vitest.unit.config.ts
npm --prefix web test
npm --prefix web run build
npm --prefix mobile run typecheck
npm --prefix mobile test -- --watch=false
```

La campagne commune utilise PostgreSQL local 18 sous Windows (`C:/Program Files/PostgreSQL/18/bin`) ou 16 sous Linux (`/usr/lib/postgresql/16/bin`) et crée son propre cluster temporaire. Elle exige les dépendances installées des trois applications :

```powershell
node backend/scripts/validate-mobile-local.mjs --team
```

Elle exerce le vrai backend, les vrais services mobiles et les vrais services Web avec des comptes fictifs et des assertions sur identifiants, séquences et contenus. Le transport de cookies Web est adapté en mémoire sous Node ; ce n'est pas une validation navigateur. SecureStore y est également remplacé par un stockage mémoire : ce n'est pas une validation native. Les rapports expurgés sont dans `docs/anas/preuves/` ; un résultat échoué reste échoué.

Avec `--serve`, le même script garde ensuite l'API temporaire ouverte pour une démonstration locale. Il affiche son URL, jamais les identifiants. Créer de nouveaux comptes fictifs depuis les interfaces. Ctrl+C nettoie le cluster. Ce mode de démonstration doit être validé séparément de la campagne automatique.

Le pipeline existant d'Abdelilah conserve les tests, analyses et images de chaque application. Une compilation Expo Web n'est pas un APK. Les essais sur téléphone, le comportement natif des cookies et SecureStore, le fournisseur IA externe et les déploiements nécessitent leurs preuves propres.

Voir [le bilan de rassemblement](docs/integration-equipe.md) pour la comparaison des branches, les corrections et les résultats réellement obtenus.
