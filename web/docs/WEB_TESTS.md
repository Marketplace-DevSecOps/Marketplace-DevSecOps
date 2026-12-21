# Tests Web et contrôles sécurité

Vérification du 21 décembre 2026 depuis `web/`.

| Contrôle | Commande | Résultat |
|---|---|---|
| Unitaires | `npm.cmd test -- --reporter=verbose` | 9 fichiers, 93 tests passés |
| HTTP serveur statique local | `npm.cmd test -- server.test.mjs --reporter=verbose` | 1 fichier, 8 tests passés |
| Playwright sécurité | PowerShell: `$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:5191'; npm.cmd exec playwright test -- --reporter=list e2e/group-4-security.spec.ts e2e/group-4-additional-evidence.spec.ts` | 4 tests passés sur Edge, Vite isolé en mode démo local; aucun compte/écriture |
| Playwright API error | PowerShell: `$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:5192'; npm.cmd exec playwright test -- --reporter=list e2e/group-4-api-error-evidence.spec.ts` | 1 test passé sur Vite local en mode API; le 500 est une fixture injectée, aucun Backend appelé |
| E2E larges | test initial via `localhost:5173` | Résultats exclus: port identifié ensuite comme un autre projet Vite (Arabic News Intelligence). Aucun processus/fichier de ce projet modifié. |
| TypeScript + production | `npm.cmd run build` | `tsc -b` et Vite build passés |
| Audit dépendances | `npm.cmd audit --audit-level=moderate` | exit 0, 0 vulnérabilité connue au moment de l’audit |
| Diff whitespace | `git diff --check` | Exit 0, aucun whitespace erroné. Git signale seulement que les fichiers LF seront convertis en CRLF au prochain passage sous Windows. |

Les logs sources sous `docs/security-evidence/reports/` sont réels. Le test complet après correction passe à 93/93. Les tests de service utilisent des mocks; ils ne sont pas des essais du Backend. Voir [`WEB_SECURITY_EVIDENCE.md`](WEB_SECURITY_EVIDENCE.md) pour la traçabilité et [`WEB_REMAINING_RISKS.md`](WEB_REMAINING_RISKS.md) pour les dépendances restantes.
