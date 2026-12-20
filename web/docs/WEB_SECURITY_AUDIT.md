# Audit de sécurité Web — périmètre et résultats

**Date :** 20 décembre 2026. **Cible :** code et tests sous `web/`, plus réponses de `web/server.mjs` dans son test isolé. Il s’agit d’une revue ciblée de code et de tests, pas d’un test d’intrusion global ni d’une certification.

## Référentiels et méthode

- [OWASP Top 10:2025](https://top10.owasp.org/2025/0x00_2025-Introduction/) : risques A01 à A10 examinés selon leur applicabilité client.
- [OWASP ASVS 5.0.0](https://asvs.owasp.org/) : exigences pertinentes d’authentification/session, contrôle d’accès, validation/sortie, communications et configuration sélectionnées; aucune revendication de conformité ASVS.
- [OWASP WSTG](https://wstg.owasp.org/) : revue des catégories authentification, gestion de session, autorisation, validation des entrées, traitement des erreurs, client et configuration. Les scénarios actifs contre un service partagé n’ont pas été exécutés.
- [OWASP API Security Top 10 (2023)](https://api-security.owasp.org/) : points de contrat/consommation, notamment API1/API2/API3/API5/API8/API10, signalés au propriétaire Backend; le frontend ne peut pas prouver les contrôles serveur.
- [Prates & Pereira, “DevSecOps practices and tools”](https://doi.org/10.1007/s10207-024-00914-z) : application du principe de contrôles vérifiables tôt, tests automatisés et traçabilité; les pipelines sont hors périmètre et n’ont pas été changés.

## Matrice OWASP Top 10:2025

| Réf. | Applicabilité et fichiers | Vérification/résultat | Risque résiduel / propriétaire |
|---|---|---|---|
| A01 Broken Access Control | `src/app/App.tsx`, `src/services/api.ts` | Routes privées redirigent sans état utilisateur; E2E le confirme. Le client ne décide pas des droits. | Autorisation par objet/action à prouver sur Backend (Mohamed); session de test requise. |
| A02 Security Misconfiguration | `server.mjs`, `server.test.mjs`, `vite.config.ts` | Tests vérifient CSP sans unsafe-inline/eval, `frame-ancestors`, nosniff, X-Frame-Options, Referrer-Policy, COOP et Permissions-Policy. L’origine API distante HTTP est rejetée. | Pas de HSTS dans le serveur Node HTTP; TLS/HSTS, CSP finale et cache des réponses privées à vérifier sur l’hébergement (Abdelilah/Mohamed). |
| A03 Software Supply Chain Failures | `package.json`, `package-lock.json` | `npm ls --depth=0`, `npm audit --audit-level=moderate`; audit : 0 vulnérabilité connue. Lockfile utilisé. | Audit dépend du registre/instant; provenance, maintenance et pipeline/SBOM non certifiés. |
| A04 Cryptographic Failures | `api.ts`, `.env.example` | Aucun secret de production codé en dur repéré; access token en mémoire; HTTPS requis hors boucle locale en build. | Chiffrement transport/TLS, refresh cookie, stockage serveur et données personnelles à vérifier hors frontend. |
| A05 Injection | composants React `App.tsx`; tests `App.test.tsx`, `group-4-security.spec.ts` | Aucun `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval` ou `Function` repéré. E2E teste balise img avec handler, SVG onload et lien javascript; rendu comme texte, aucun nœud actif/effet global. | Tester aussi les contextes d’intégration futurs (Markdown, HTML riche, upload) avant de les ajouter. |
| A06 Insecure Design | `api.ts`, `domain.ts`, formulaires | Schémas bornent email, nom, texte, prix, IDs, pagination et réponses. Les opérations sensibles restent API-only en mode réel. | Limites métier et rate limit doivent être imposés côté Backend. |
| A07 Authentication Failures | `Auth`, `api.ts`, `api.test.ts` | Validation avant callback, erreurs API génériques, token mémoire, refresh coalescé, invalidation d’anciens refresh et test absence/malformation CSRF sans fetch. | Cookies HttpOnly/Secure/SameSite, politique de mot de passe, brute-force, logout/révocation à valider avec Mohamed. |
| A08 Software or Data Integrity Failures | `domain.ts`, `api.ts`, `realtime.ts` | Validation runtime stricte des DTO et ACK Socket.IO; données inattendues rejetées. | Signature/intégrité du build et provenance d’artefacts relèvent du CI/CD (Abdelilah). |
| A09 Security Logging and Alerting Failures | `api.ts`, `App.tsx` | Le client ne journalise pas les tokens; identifiant de requête affiché seulement s’il satisfait une forme bornée. | Logs, alertes et corrélation serveur à examiner côté Backend/DevSecOps; console de production non auditée. |
| A10 Mishandling of Exceptional Conditions | `api.ts`, composants et tests | Timeout 10 s, erreurs neutralisées, réponses JSON/DTO malformées rejetées, états de reprise présents; build/tests verts. | Réseau réel, révocation et erreurs production/authentifiées non exhaustivement éprouvés. |

## Authentification et sessions

- Auth UI valide e-mail, longueurs et confirmation avant l’action; mot de passe reste dans un champ `password`; aucun stockage persistant de mot de passe observé. Le test E2E utilise une valeur fictive invalide et ne déclenche aucune écriture.
- Le token d’accès est une variable mémoire et est absent de `localStorage`. Les annonces de démonstration peuvent être persistées dans `sessionStorage`; ce mécanisme est explicitement démo et ne doit jamais porter de session réelle.
- La lecture du cookie CSRF `mp_csrf` et l’envoi `X-CSRF-Token` sont présents pour refresh/logout. Le test confirme qu’un cookie absent ou un encodage invalide empêche tout `fetch`. La validité du token côté serveur n’est pas testée ici.
- Le refresh utilise cookie credentials et est coalescé. Les résultats concurrents d’une ancienne session sont rejetés. Les requêtes mutatives ne sont pas rejouées automatiquement par défaut; l’envoi de message a une exception explicite `retryAfterRefresh` et s’appuie sur `clientMessageId`: le Backend doit garantir l’idempotence.
- Redirections de retour sont acceptées uniquement si elles sont relatives au même origin; les destinations `//host`, HTTPS externe et antislash retombent vers `/catalogue`, test unitaire.
- La présence de `user` côté React n’est qu’un état d’interface. Les APIs doivent authentifier et autoriser chaque requête. Pas d’accès authentifié réel sans compte de test autorisé.
- Les propriétés HttpOnly, Secure et SameSite sont contrôlées à l’émission du cookie Backend, jamais par le code React. Le logout client efface le token; confirmation de révocation serveur dépend de Mohamed.

## API, erreurs, entrées et sorties

`api.ts` centralise `GET`, `POST`, `PATCH` et `DELETE`, encode les paramètres via `URLSearchParams`, restreint les chemins, rejette une configuration distante non HTTPS, inclut credentials, impose timeout/AbortSignal, valide les réponses Zod et réduit les messages HTTP à des textes connus. Les corps API ne sont pas rendus comme HTML. `realtime.ts` valide les ACK et messages selon Zod. Les actions assistant sont non rejouées automatiquement; aucun quota n’a été consommé dans les vérifications de cette phase.

`safeInternalDestination` bloque redirections externes. Les données de recherche ont une borne UI; les schémas formulaires contrôlent limites/format. Ces validations améliorent l’UX, mais le serveur doit refaire toutes les validations et autorisations.

## En-têtes, navigateur et dépendances

`server.mjs` émet CSP restrictive, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, COOP et Permissions-Policy; le test de serveur les contrôle effectivement. Ce résultat concerne ce serveur statique seulement. HSTS nécessite un point d’entrée TLS réel; `Cache-Control` des API privées est à vérifier côté Backend/proxy. La configuration Vite de développement n’est pas une configuration de déploiement.

Playwright Edge, Vitest, TypeScript/build et `npm audit` ont été utilisés. Aucun outil SAST dédié n’est installé/ajouté; l’inspection `rg` est un contrôle manuel limité, pas une preuve d’absence générale.

## Constats et corrections

- **Aucun sink HTML dangereux repéré** dans les sources inspectées. Test de rendu adversarial ajouté/renforcé.
- **CSRF client négatif insuffisamment testé auparavant** : ajout de tests cookie absent et mal formé, avec assertion qu’aucun réseau n’est appelé.
- **Open redirect négatif insuffisamment testé auparavant** : tests des destinations internes et externes/mal formées ajoutés.
- **Aucun problème de dépendance connu** selon npm audit au moment du contrôle.
- Aucun défaut serveur n’a été modifié; les lacunes de sécurité au Backend/infrastructure sont des actions coordonnées, pas des contrôles revendiqués.

Voir `WEB_SECURITY_EVIDENCE.md` et `WEB_REMAINING_RISKS.md` pour la traçabilité et les limites.
