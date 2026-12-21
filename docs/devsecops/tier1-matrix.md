# Matrice Tier 1 — nouvelle évaluation du 21 décembre 2026

Les onze pratiques correspondent au [Tableau 7, p. 14 de Prates et Pereira](https://link.springer.com/content/pdf/10.1007/s10207-024-00914-z.pdf#page=14), vérifié directement. Point de départ distant develop `5121a7a318fe2a7a0e09493289805a2d1f89c7c5`, étiquette locale `tier1-start-5121a7a`. Colonne initiale selon l’audit du 20/12 sur 29524e5.

**6/11 validées, 5 partielles.** [X] exige une réalisation vérifiée. [~] indique une preuve ou une action encore nécessaire. [ ] signifie absent et [?] invérifiable. La cible de 11/11 suppose la clôture vérifiée de chaque point des [interventions humaines](human-actions.md). Une configuration seule ne suffit pas.

| Avant | Pratique | Outil et étape | Détection, remédiation et vérification | État |
|---|---|---|---|---|
| `[~]` | [SAST](evidence/sast/README.md) | Semgrep et ESLint sur push et PR | Cible CI root corrigée dans 186f4c0. Blocage puis réussite sur la démo. SonarCloud en attente. | `[~]` |
| `[~]` | [DAST](evidence/dast/triage.md) | ZAP après déploiement | Routes protégées atteintes. Import limité dans c36568d. Réponses HTML à qualifier et nouvelle analyse requise. | `[~]` |
| `[X]` | [Automated Security Testing](evidence/tests/README.md) | Vitest et Jest dans la CI | Échecs bloquants observés. Régression locale sur PostgreSQL vierge, Web et mobile réussis. | `[X]` |
| `[X]` | [Vulnerability Scanning](evidence/scanning/README.md) | npm audit, Trivy et ECR aux builds et à la publication | tar et sharp corrigés, contrôles historiques vérifiés. Aucun HIGH ou CRITICAL npm local. | `[X]` |
| `[ ]` | [Continuous Monitoring](evidence/monitoring/README.md) | CloudTrail, Logs, SNS et cron | Alarme réelle confirmée. Filtre efc8145 simulé, plan non appliqué (politiques inconnues). Dispatch HTTP 404 avant fusion. Cron à valider sur develop. | `[~]` |
| `[X]` | [Continuous Integration](evidence/ci/README.md) | Actions CI sur push et PR, barrière avant AWS | Échec bloquant et réussite sur staging vérifiés. Le refus Sonar sur develop reste à résoudre au titre du SAST. | `[X]` |
| `[~]` | [Threat Modeling](threat-models.md) | STRIDE en conception et revue | Inventaire des cinq périmètres. CSP et types MIME corrigés dans b12a63b, 9 tests serveur réussis. | `[X]` |
| `[~]` | [Shift Left Security](evidence/shift-left/README.md) | Gitleaks et ESLint avant commit, CI sur PR | Hook facultatif 288fa3d. Témoin bloqué, index propre et changements réels acceptés, CI indépendante. | `[X]` |
| `[~]` | [Collaboration](evidence/collaboration/README.md) | Suivi GitHub et synchronisation | Huit tickets neutres assignés et reliés à la PR #44. État et étiquettes vérifiés par API. | `[X]` |
| `[~]` | [Continuous Deployment](evidence/cd/README.md) | ECR, SSM, smoke test et restauration | Livraison validée sur 5121a7a. Démonstration du retour arrière soumise à autorisation. | `[~]` |
| `[~]` | [Code Review](evidence/review/README.md) | CODEOWNERS et checklist de PR | Configuration 6ff5b98. Protection et preuve de revue indépendante à produire. | `[~]` |

Les liens de chaque pratique mènent aux preuves, y compris les exécutions historiques sur les composants inchangés. Voir aussi [régression et audits locaux](evidence/tests/local.md), [branche de travail](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/tree/feature/tier1-completion) et [journal](progress.md). La [PR #44](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/44) attend une revue. [#43](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/43) reste en brouillon. Confirmation humaine du Tableau 7 en attente dans #39. Aucun déploiement depuis la branche.

## Démonstration de cinq minutes

1. 0:00–0:40 — Montrer le Tableau 7 et les deux statuts de la matrice. Ouvrir STRIDE Web puis la correction CSP.
2. 0:40–1:35 — Montrer le refus Gitleaks et les deux résultats Semgrep de la branche jetable, y compris le chemin isolé.
3. 1:35–2:30 — Présenter les cinq cas négatifs de la fiche tests et comparer tar et sharp avant et après correction.
4. 2:30–3:20 — Comparer la chaîne CI bloquée et celle de staging réussie. Montrer les 200 protégés et la limite de corrélation du DAST.
5. 3:20–4:20 — Montrer la transition de l’alarme puis les neuf événements simulés. Expliquer pourquoi OIDC reste détecté.
6. 4:20–5:00 — Montrer la condition de restauration, le calendrier et les protections encore à valider. Aucun test perturbateur en séance.
