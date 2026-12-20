# Tests Web et résultats réels

Date : 20 décembre 2026. Les commandes sont à lancer depuis `web/`, sauf mention contraire. Aucune opération de données Backend n’est incluse.

## Exécutés dans cette finalisation

| Commande | Résultat |
|---|---|
| `npm.cmd test` | Réussi : 6 fichiers, 57 tests |
| `npm.cmd run build` | Réussi : `tsc -b` puis `vite build` |
| `npx.cmd playwright test e2e/group-4-security.spec.ts` | Réussi avec Microsoft Edge : 2/2 tests, aucun POST/PUT/PATCH/DELETE observé par les scénarios |
| `npm.cmd run security:audit` (accès réseau autorisé) | Réussi : 0 vulnérabilité connue |
| `npm.cmd ls --depth=0` | Toutes les dépendances directes résolues, dont Playwright 1.66.1 |

Les captures E2E sont prises à 1280 × 800 CSS dans le mode démo, avec suffixes uniques. Le test XSS injecte du texte local seulement, aucune donnée n’est envoyée à l’API. Le test auth soumet un e-mail invalide et ne crée pas de compte.

## Résultats antérieurs encore pertinents

Le précédent rapport de session a documenté les tests responsive/API publiques et les captures des groupes 2/3. Ils n’ont pas tous été relancés dans cette passe, car les fichiers concernés n’ont pas tous changé. Ne pas interpréter ce document comme une nouvelle exécution de toute la suite E2E. Les parcours réels authentifiés n’ont pas été exécutés.

## Contrôles non exécutés

- `integration/shared-backend.test.ts` n’a pas été lancé : inspection du test montre login avec comptes d’équipe, opérations de messagerie, envois idempotents et logout. Cela viole la contrainte de tests sans écriture métier.
- Aucun compte de test autorisé fourni; profil/listings/messages réellement authentifiés non vérifiés.
- Aucun endpoint Assistant appelé : quota et contrat IA réels non validés.
- Aucun test de production, CORS/cookies/HSTS/headers de reverse proxy ni scan DAST externe.
- Aucun SAST spécialisé ajouté ou exécuté. `rg` source est un contrôle manuel ciblé, incomplet par nature.
- Les tests de chargement/empty/error/retry antérieurs sont cités comme résultats antérieurs et non rejoués ici.

## Reproduction sûre

```powershell
cd web
npm.cmd test
npm.cmd run build
npm.cmd run security:audit
npx.cmd playwright test e2e/group-4-security.spec.ts
```

Pour les E2E, Vite doit servir `http://localhost:5173` en mode démo et Edge doit être disponible (`channel: msedge`). Le test d’intégration partagé n’est pas une commande sûre à lancer sans environnement de test explicitement autorisé et sans accepter ses écritures.

## Preuves de sécurité visuelles ajoutées le 20 décembre 2026

Scénarios Playwright additionnels exécutés avec Microsoft Edge, sans appel de méthode HTTP mutative :

| Commande | Résultat réel |
|---|---|
| `npx.cmd playwright test e2e/group-4-additional-evidence.spec.ts` (Vite mode démo) | Réussi : 1/1; paramètre de recherche synthétique XSS affiché comme texte inerte; aucun élément actif; capture SEC_004 |
| `npx.cmd playwright test e2e/group-4-api-error-evidence.spec.ts` (Vite mode API, routes API interceptées par Playwright) | Réussi : 1/1; réponse 500 de fixture locale masquée par message neutre; détails de fixture absents; aucun POST/PUT/PATCH/DELETE; capture SEC_005 |

Les deux tests ont utilisé le serveur Vite local démarré pour cette passe sur le port 5173, puis arrêté à la fin. Le port Backend 3000 n’a pas été utilisé. Les captures SEC_001–SEC_003 existaient avant cette passe et ont été préservées.
