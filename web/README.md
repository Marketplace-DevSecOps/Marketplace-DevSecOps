# Client Web Marketplace

Application frontend de la marketplace construite avec React, TypeScript et Vite. Le client prend en charge les parcours publics, le catalogue et les détails produit, les formulaires d’authentification, les espaces profil/annonces, la messagerie et l’assistant. Le mode de démonstration est local et doit être distingué des données API.

## Architecture

- `src/app/` : routes, pages, composants et styles de l’application.
- `src/services/` : client API, session, médias, messages, temps réel et démonstration locale.
- `src/domain.ts` : schémas et types de données.
- `e2e/` : scénarios Playwright.
- `scripts/` : outils locaux, dont le rendu des preuves de sécurité.
- `docs/` : procédures, rapports, risques et matrice des preuves.
- `server.mjs` : serveur statique Node utilisé dans certains tests et déploiements locaux.

## Technologies

React 19, TypeScript 5, Vite 7, React Router, Zod, Vitest, Testing Library et Playwright Test. Le navigateur Edge est utilisé par la configuration Playwright (`channel: "msedge"`). Les versions résolues sont consignées dans `package-lock.json`.

## Installation et lancement

Depuis ce dossier :

```powershell
npm ci
npm run dev
```

Le serveur Vite s’ouvre normalement sur `http://localhost:5173`. Pour le build de production :

```powershell
npm run build
npm run preview
```

## Configuration API

Créer une configuration locale à partir de `.env.example` et ne jamais commiter de fichier `.env*` contenant des secrets. L’URL frontend est une configuration publique, pas un emplacement pour credentials. Le client exige HTTPS pour une origine distante; HTTP est réservé au développement local avec les restrictions du code de configuration. `VITE_DEMO_MODE` permet le mode de démonstration local; celui-ci ne doit pas être présenté comme un résultat réel du Backend.

Les contrats API restent ceux fournis par le Backend. Le frontend ne remplace pas l’autorisation, la validation, le CSRF ni les contrôles de quota côté serveur.

## Fonctionnalités et protections présentes

- Validation de formulaires et de DTO côté client avec schémas stricts.
- Rendu React de texte utilisateur sans rendu HTML arbitraire constaté dans les parcours testés.
- Jeton d’accès conservé en mémoire; garde client avant refresh/logout lorsque le cookie CSRF requis manque ou est mal formé.
- Réutilisation d’un refresh concurrent et rejet d’une réponse de session obsolète; requêtes non idempotentes non rejouées automatiquement.
- Destinations de retour d’authentification limitées à une destination interne sûre.
- Allowlist client des images produit et validation locale des images avant upload; ces contrôles ne remplacent pas la validation serveur.
- Validation de messages/ACK de temps réel et séquence d’historique dans les fonctions Web.
- Le serveur statique définit CSP, anti-frame, `nosniff`, Referrer Policy, COOP et Permissions Policy dans le code testé.

Ces contrôles ont des portées différentes. Voir les statuts et limites détaillés dans [`docs/WEB_SECURITY_EVIDENCE.md`](docs/WEB_SECURITY_EVIDENCE.md); aucune conformité ASVS globale n’est revendiquée.

## Tests et audit

```powershell
npm test
npm run build
npx playwright test
npm run security:audit
```

Résultats de la passe documentée du 21 décembre 2026 : 93/93 tests Vitest, 4/4 scénarios Playwright de sécurité, build TypeScript/Vite réussi et `npm audit` avec zéro vulnérabilité connue à l’instant de l’audit. Les E2E de sécurité étaient exécutés en local avec mode démo ou réponse fixture; ils ne prouvent pas la sécurité du Backend. Résultats source : [`docs/security-evidence/reports/`](docs/security-evidence/reports/).

## Preuves de sécurité

L’index complet est [`docs/security-evidence/README.md`](docs/security-evidence/README.md). Il relie chaque identifiant à un test, un statut et une capture technique dans [`docs/security-evidence/screenshots/`](docs/security-evidence/screenshots/). Les rapports source sont sous `docs/security-evidence/reports/`.

- **SIMULÉ** : test avec mock, fixture, données locales ou UI de démonstration.
- **VALIDÉ RÉELLEMENT** : contrôle observé par exécution/HTTP locale dans le périmètre explicite.
- **NON VALIDÉ** : la preuve nécessaire n’est pas disponible.
- **ACTION REQUISE** : dépendance ou vérification à planifier avec le responsable nommé.

Les 26 captures techniques ne contiennent pas de token, mot de passe ni donnée personnelle. Elles ne sont pas des captures décoratives de l’interface. Les images SEC_001–SEC_005 sont des captures Playwright de scénarios locaux; SEC_006–SEC_026 sont des rendus des résultats techniques sourcés, pas des captures de la boutique.

## Limites et responsables

- Sessions/cookies, CSRF serveur, CORS et autorisation par compte/objet : Backend (Mohamed).
- Contrat et comportement réel Socket.IO/messagerie : Anas.
- Authentification, quotas et endpoint IA : Abdelilah.
- Headers du déploiement, TLS/HSTS, cache, journaux, provenance/SBOM : responsables Backend/DevSecOps.

Les parcours authentifiés n’ont pas été prouvés avec un vrai compte de test; aucun compte n’a été créé. Aucun message, annonce ou requête IA n’a été envoyé dans cette passe. Les risques ouverts sont listés dans [`docs/WEB_REMAINING_RISKS.md`](docs/WEB_REMAINING_RISKS.md). Les captures antérieures générales sont indexées séparément dans [`docs/WEB_SCREENSHOTS.md`](docs/WEB_SCREENSHOTS.md).
