# Régression locale — nouveau relevé du 21/12/2026

Node 24.19.0. Contrôles lancés après les corrections Web sur la base 5121a7a. Les tests applicatifs précèdent les ajustements CI et la mise entre guillemets de deux exemples OpenAPI dans 186f4c0. Aucun test non lancé n’est compté.

| Projet | Commande | Résultat |
|---|---|---|
| backend | npm run typecheck, npm run lint, npm run build | Codes 0 |
| backend | npm test standard | Tests non exécutés sous cette commande. Prisma a refusé migrate reset lancé par l’agent. Aucune autorisation forcée. |
| backend | npm test -- --config <configuration temporaire> | 88 fichiers réussis, 1 295 tests réussis et 1 ignoré, 248,63 s |
| backend | npm run test:realtime | 35 réussites sur 2 fichiers, décompte distinct |
| web | npm test et npm run build | 94 réussites sur 9 fichiers, build réussi. Avant correction, 4 échecs sur 9 tests serveur, puis 9 réussites. |
| mobile | npm run typecheck et npm test | Typage réussi, 484 réussites sur 36 suites |
| ZAP | python -B -m unittest discover -s .github/zap -p 'test_*.py' | 11 réussites hors ligne |

Pour la suite complète, démarrage d’un conteneur PostgreSQL 16 vierge sur un port dynamique de boucle locale, base marketplace_test. DATABASE_URL_TEST et DATABASE_URL_MIGRATE pointaient vers cette base. Après npm run db:migrate:deploy, la configuration temporaire reprenait vitest.config.ts en remplaçant uniquement globalSetup par un tableau vide. L’initialisation par migrations sur base neuve remplaçait le reset destructif. Conteneur arrêté et configuration retirée. Le contrôle standard reste prouvé séparément par la [CI historique](README.md).

Audit npm local des trois lockfiles avec npm audit --audit-level=high. Backend 1 faible, Web 0, mobile 22 modérées. Aucun HIGH ou CRITICAL. Aucune mise à jour forcée. Le contrôle [IaC de la branche](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50714435063) confirme les deux validations Terraform et TFLint, Trivy et l’exécution de Checkov en mode informatif.
