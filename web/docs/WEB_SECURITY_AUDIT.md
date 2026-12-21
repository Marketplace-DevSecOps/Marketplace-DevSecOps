# Audit de sécurité du frontend Web

## Revalidation après réconciliation avec develop

Le worktree réconcilié a passé 104/104 tests Vitest dans 10 fichiers, le build (`tsc -b && vite build`), et `npm audit` (zéro advisory connue au moment de l'exécution). Sept tests Edge ont passé: responsive/public, pages restantes en mode API, lectures GET locales et quatre états UI de sécurité SEC_034 à SEC_037. Aucun appel API d'écriture n'a été observé dans ces parcours.

Les captures SEC_034 à SEC_037 proviennent de l'application réelle en mode API local, sans mock/interception: redirection `/profil` vers `/connexion` (assertion d'URL dans le test), rejet syntaxique d'un e-mail sans POST, valeur HTML inerte dans le champ de recherche, puis vrai GET HTTP 404 d'un produit inexistant présenté sans détails techniques. Elles ne prouvent pas un login refusé par le Backend, une session authentifiée, logout/expiration, un 500 réel, des cookies après login, ni les headers du déploiement.

`npm run lint` n'a pas pu s'exécuter: `eslint` est absent de `node_modules`; aucune installation n'a été faite. Le test multi-compte/temps réel de `integration/browser/shared-project.spec.ts` a été exclu car il écrit des messages et dépend d'identifiants secrets. L'ancien inventaire SEC_001 à SEC_033 conserve ses marqueurs `SIMULÉ` et ses limites.

Date: 21 décembre 2026. Périmètre limité à `web/`, y compris tests du serveur statique local `web/server.mjs`. Méthode de classement: OWASP Top 10 2025, ASVS et WSTG. Ce document n’est ni un pentest complet ni une certification.

## Résultats réexécutés

- Vitest: 93/93 tests, 9/9 fichiers passés (`npm.cmd test -- --reporter=verbose`). Les cas d’API, session, médias et temps réel reposent en partie sur mocks/fixtures.
- Tests `server.test.mjs`: 8/8 passés; serveur Node local isolé et réponses HTTP locales.
- Playwright sécurité dédiée: 4/4 scénarios passés avec Microsoft Edge et Vite du worktree sur `127.0.0.1:5191`, `VITE_DEMO_MODE=true`, sans requêtes métier d’écriture.
- Playwright API-error: un premier run en mode démo échoue (SEC_005); un run API-mode local sur `127.0.0.1:5192` avec réponse 500 injectée passe (SEC_027). Ce résultat est simulé et n’appelle pas le Backend.
- Une exécution pointée sur `localhost:5173` n’est pas une preuve Marketplace: le port appartient à un autre projet local. Aucun changement n’a été fait à ce processus.
- TypeScript et build de production: `npm.cmd run build` réussi (`tsc -b && vite build`).
- `npm.cmd audit --audit-level=moderate`: 0 vulnérabilité connue au moment de l’audit. Ce résultat ne couvre pas provenance/SBOM.
- `git diff --check` est propre sur le commit audité. Git peut afficher un avertissement de conversion LF/CRLF propre à `core.autocrlf`; aucun whitespace erroné n’est signalé.

## Classement OWASP et limites

| Domaine | Éléments effectivement testés | Portée |
|---|---|---|
| A01 Broken Access Control | Redirection UX de route privée et destinations internes | Le serveur et BOLA/RBAC ne sont pas prouvés |
| A02 Security Misconfiguration | CSP, nosniff, frame, referrer, COOP, Permissions Policy sur serveur statique local; origine CSP et API HTTPS | Pas d’en-têtes/CORS/TLS/HSTS/cache de staging ou prod |
| A03 Software Supply Chain Failures | npm audit: zéro advisory connue à l’exécution | Provenance/SBOM/pipeline non vérifiés |
| A04 Cryptographic Failures | Politique de rejet HTTP distant et URL d’upload HTTPS | Cookies réels/TLS déployé non vérifiés |
| A05 Injection | Affichage React texte, URL query, URL image | Exécution locale, démo/fixtures |
| A06 Insecure Design | Schémas client, validation formulaire et annonce | Le client peut être contourné; serveur doit valider |
| A07 Authentication Failures | Garde UI, stockage token mémoire, CSRF client, refresh, redirection | Session/cookie/rotation/auth serveur non validés |
| A08 Software or Data Integrity Failures | DTO, ACK temps réel, continuité de l’historique | Mocks, pas d’interop Backend |
| A09 Security Logging and Alerting Failures | Aucun audit de logs de prod accessible | NON VÉRIFIÉ |
| A10 Mishandling of Exceptional Conditions | Message d’erreur UI testé en unitaire; Playwright API-mode vérifie le message générique avec un 500 injecté (SEC_027) | E2E réussi uniquement avec fixture locale; l’erreur du Backend réel n’a pas été testée |

## Preuves

L’inventaire ligne par ligne est dans [`WEB_SECURITY_EVIDENCE.md`](WEB_SECURITY_EVIDENCE.md); les risques R-01–R-12 et responsables dans [`WEB_REMAINING_RISKS.md`](WEB_REMAINING_RISKS.md). Les captures SEC_001–033 montrent les sorties brutes du test runner/commande npm, pas des écrans applicatifs simulés. L’image SEC_005 conserve le résultat négatif sans le maquiller. Audit de branche : `feature/hanane-web-phase1` au commit `a2e6acc`; au contrôle du 21 décembre 2026, `origin/develop` était 14 commits devant et contenait des changements Web non intégrés ici. Les résultats de cette matrice ne valident donc pas ces changements plus récents.

Les dépendances encore ouvertes portent sur cookies/CSRF/autorisation/CORS et images avec Mohamed, messagerie temps réel avec Anas, IA et quotas avec Abdelilah, puis hébergement/TLS/HSTS avec les responsables DevSecOps.
