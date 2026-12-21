# Tests de sécurité automatisés

Nouvelle synthèse du 21 décembre 2026. Résultats extraits des journaux GitHub Actions du commit `5121a7a`, avant les modifications de cette branche. Les trois jobs ont réussi même si le contrôle Sonar a ensuite échoué sur develop.

| Suite dans `.github/workflows/ci.yml` | Résultats du job | Couverture exportée |
|---|---|---|
| [Backend](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50704614660/job/156461167772) · PostgreSQL isolé, migrations de test, types, Vitest | 1 294 réussis et 2 ignorés sur 88 fichiers dont 1 ignoré | `backend/coverage/lcov.info` |
| [Web](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50704614660/job/156461167652) · Vitest | 93 réussis sur 9 fichiers | `web/coverage/lcov.info` |
| [Mobile](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50704614660/job/156461167569) · types et Jest | 484 réussis sur 36 suites | `mobile/coverage/lcov.info` |

Le script backend conserve puis renvoie le code de sortie de Vitest. Web et mobile propagent directement l’erreur. Les étapes de publication sous `always()` ne transforment pas un échec en succès. Lors du [run sur 87734b9](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50694212917/job/156428298528), les étapes de test backend et d’envoi de la couverture ont échoué. GitHub a ignoré l’intégration, le build, le SAST et les scans des images. Les trois suites puis l’intégration ont réussi [sur staging](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50704621003).

## Cinq cas pour la démonstration

Depuis `backend/`, avec la base de test prête, exécuter `npm test -- tests/security/products-bola.test.ts tests/security/csrf-origin.test.ts tests/security/quotas.test.ts tests/security/log-hygiene.test.ts tests/assistant/security/chat-security.test.ts --reporter=verbose`.

| Fichier sous `backend/tests/` | Action et résultat attendus |
|---|---|
| `security/products-bola.test.ts` | Un autre vendeur présente une version obsolète. Le code 404 évite de révéler l’existence de l’annonce. |
| `security/csrf-origin.test.ts` | Une origine étrangère entraîne un refus 403 sans mutation. |
| `security/quotas.test.ts` | Modifier X-Forwarded-For ne réinitialise pas le quota quand le proxy n’est pas approuvé. |
| `security/log-hygiene.test.ts` | Les journaux contiennent les événements de sécurité et les identifiants de corrélation sans secret. |
| `assistant/security/chat-security.test.ts` | Une injection indirecte dans la description d’un produit ne provoque que la recherche prévue. Le test ne valide pas le fournisseur Gemini en ligne. |

Les autres tests de [sécurité backend](../../../../backend/tests/security/) couvrent notamment les jetons, cookies, CORS, en-têtes, autorisations des conversations et messages, injections, fuites, dépendances et inventaire des routes. Voir aussi `web/src/services/{api,media,realtime}.test.ts`, `web/server.test.mjs` et `mobile/src/tests/{authenticated-http,session-controller,session-integration,auth-contract}.test.ts`.

Le job d’intégration exécute `npm run test:integration` avec PostgreSQL 16 et archive `shared-protocol-integration-<sha>`. Les tests opérationnels couvrent la décision de déployer, le traitement des rapports ZAP et le démontage simulé. La CI partagée ne lance pas explicitement `npm run test:realtime` du backend. Vitest web exclut `e2e/` et `integration/` de sa suite ordinaire.
