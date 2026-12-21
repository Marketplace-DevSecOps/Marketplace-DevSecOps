# Vérification du frontend Web

## Exécution de cette passe

Le 21 décembre 2026, avec Node `v24.22.3` et npm `11.19.1` :

| Contrôle | Commande exécutée | Résultat |
|---|---|---|
| Tests unitaires et tests du serveur isolé | `npm.cmd test -- --reporter=json --outputFile=docs/security-evidence/reports/vitest-results.json` | 9 fichiers de test, 19 suites, 93 tests passés, 0 échec |
| Build TypeScript + Vite | `npm.cmd run build` | Réussi; inclut `tsc -b` |
| Playwright XSS / route privée / auth | `npx.cmd playwright test e2e/group-4-security.spec.ts e2e/group-4-additional-evidence.spec.ts --reporter=list --output=docs/security-evidence/reports/pw-demo-artifacts` | 3 tests passés, mode local/démo; aucune écriture Backend |
| Playwright erreur catalogue API | `npx.cmd playwright test e2e/group-4-api-error-evidence.spec.ts --reporter=list --output=docs/security-evidence/reports/pw-api-error-artifacts` | 1 test passé; 500 injectée par fixture, pas réponse Backend |
| Audit dépendances | `npm.cmd audit --audit-level=moderate --json` | exit 0; 0 vulnérabilité connue (tous niveaux à 0) |

Les rapports JSON Vitest et npm sont conservés sous [`security-evidence/reports/`](security-evidence/reports/). Les runs Playwright utilisent aussi des répertoires de sortie dédiés sous `reports/`. Aucune requête de mutation n’a été faite à l’API métier. Les preuves par capture sont détaillées dans [`WEB_SECURITY_EVIDENCE.md`](WEB_SECURITY_EVIDENCE.md).

## Limites

- Les tests UI avec mode démo, fixture ou mocks restent **SIMULÉS** pour les systèmes distants.
- Le serveur testé par Vitest est une instance HTTP locale isolée créée pour le test, pas l’hébergement de staging/production.
- Aucun utilisateur réel n’a été créé ni authentifié; aucune annonce, aucun message et aucune requête IA n’ont été envoyés.
- L’audit npm est ponctuel et dépend des advisories disponibles au moment de l’exécution.
- Les tests n’attestent pas de la sécurité Backend, du pipeline partagé ou de la conformité complète OWASP ASVS.
