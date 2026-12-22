# Matrice Tier 1 — nouvelle évaluation du 21 décembre 2026

Les onze pratiques correspondent au [Tableau 7, p. 14 de Prates et Pereira](https://link.springer.com/content/pdf/10.1007/s10207-024-00914-z.pdf#page=14), vérifié directement. Point de départ distant develop `5121a7a318fe2a7a0e09493289805a2d1f89c7c5`, étiquette locale `tier1-start-5121a7a`. Colonne initiale selon l’audit du 20/12 sur 29524e5.

**6/11 validées, 5 partielles (mise à jour du 21/12/2026 en soirée, voir la section « Résultats de la nuit »).** [X] exige une réalisation vérifiée. [~] indique une preuve ou une action encore nécessaire. [ ] signifie absent et [?] invérifiable. La cible de 11/11 suppose la clôture vérifiée de chaque point des [interventions humaines](human-actions.md). Une configuration seule ne suffit pas.

| Avant | Pratique | Outil et étape | Détection, remédiation et vérification | État |
|---|---|---|---|---|
| `[~]` | [SAST](evidence/sast/README.md) | Semgrep et ESLint sur push et PR | Cible CI root corrigée dans 186f4c0. Blocage puis réussite sur la démo. SonarCloud tourne sur les PR (#45 fusionnée), porte du projet OK (couverture du nouveau code 81,7 %), sept alertes marquées WONTFIX (API). Porte encore en échec sur les PR #47 et #48 : à lever avant [X]. | `[~]` |
| `[~]` | [DAST](evidence/dast/triage.md) | ZAP après déploiement | Routes protégées atteintes. Import limité dans c36568d. Réponses HTML à qualifier. Deux exécutions quotidiennes sur develop, job ZAP en échec (URL de départ 404), correctif en attente de fusion : non validé. | `[~]` |
| `[X]` | [Automated Security Testing](evidence/tests/README.md) | Vitest et Jest dans la CI | Échecs bloquants observés. Régression locale sur PostgreSQL vierge, Web et mobile réussis. | `[X]` |
| `[X]` | [Vulnerability Scanning](evidence/scanning/README.md) | npm audit, Trivy et ECR aux builds et à la publication | tar et sharp corrigés, contrôles historiques vérifiés. Aucun HIGH ou CRITICAL npm local. | `[X]` |
| `[ ]` | [Continuous Monitoring](evidence/monitoring/README.md) | CloudTrail, Logs, SNS et cron | Filtre CIS 4.1 appliqué le 21/12/2026 à 13:40 UTC (1 modification, 0 création, 0 destruction, voir [apply-a1.md](evidence/monitoring/apply-a1.md)). Alarme CPU réelle `marketplace-staging-ec2-cpu-high` déclenchée le 21/12/2026 à 17:51 UTC, incident analysé et remédié dans la PR #64 (rapport `incident-2026-12-21-patch-scan.md` sur la branche fix/staging-patching, non fusionnée). Dispatch HTTP 404 avant fusion. Cron à valider sur develop. | `[~]` |
| `[X]` | [Continuous Integration](evidence/ci/README.md) | Actions CI sur push et PR, barrière avant AWS | Échec bloquant et réussite sur staging vérifiés. Le refus Sonar sur develop reste à résoudre au titre du SAST. | `[X]` |
| `[~]` | [Threat Modeling](threat-models.md) | STRIDE en conception et revue | Inventaire des cinq périmètres. CSP et types MIME corrigés dans b12a63b, 9 tests serveur réussis. | `[X]` |
| `[~]` | [Shift Left Security](evidence/shift-left/README.md) | Gitleaks et ESLint avant commit, CI sur PR | Hook facultatif 288fa3d. Témoin bloqué, index propre et changements réels acceptés, CI indépendante. | `[X]` |
| `[~]` | [Collaboration](evidence/collaboration/README.md) | Suivi GitHub et synchronisation | Huit tickets neutres assignés et reliés à la PR #44. État et étiquettes vérifiés par API. | `[X]` |
| `[~]` | [Continuous Deployment](evidence/cd/README.md) | ECR, SSM, smoke test et restauration | Livraison validée sur 5121a7a. PR de promotion #47 develop vers staging ouverte, non fusionnée : aucun nouveau déploiement. Retour arrière (#43) non exécuté. | `[~]` |
| `[~]` | [Code Review](evidence/review/README.md) | CODEOWNERS et checklist de PR | Configuration 6ff5b98. Protection appliquée le 21/12/2026 par l’administrateur edothecreator via l’API sur develop et staging : 1 approbation requise, revues périmées rejetées, approbation du dernier push requise, enforce_admins actif, 13 contrôles requis, ni force push ni suppression ([exports bruts](evidence/review/)). #44 approuvée avant fusion. Reste `[~]` jusqu’à la fusion d’une PR approuvée par un tiers sous cette protection (non encore observée). | `[~]` |

Les liens de chaque pratique mènent aux preuves, y compris les exécutions historiques sur les composants inchangés. Voir aussi [régression et audits locaux](evidence/tests/local.md), [branche de travail](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/tree/feature/tier1-completion) et [journal](progress.md). La [PR #44](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/44) est fusionnée dans develop. [#43](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/43) reste en brouillon. Confirmation humaine du Tableau 7 en attente dans #39. Aucun déploiement depuis la branche.

## Résultats de la nuit du 21/12/2026

Le score Tier 1 reste 6/11 : aucune pratique ne change de statut, faute de preuve complète.

| Tâche | Résultat | Preuve | Statut |
|---|---|---|---|
| A1 filtre CIS 4.1 | Appliqué seul à 13:40 UTC, alarme toujours horaire | [apply-a1](evidence/monitoring/apply-a1.md), [a1-late-check](evidence/monitoring/a1-late-check.md) | exécuté, non validé |
| A2 surveillance quotidienne | Deux dispatchs sur develop, npm et trivy OK, zap en échec, ticket #46 dédoublonné. Cron 04:17 UTC non observé | [scheduled-security](evidence/scheduled-security/README.md) | exécuté, non validé |
| A3 SonarCloud | Porte du projet OK, sept alertes WONTFIX. PR #47 et #48 en échec (couverture) | [sonarcloud-pr](evidence/sonarcloud-pr.md) | exécuté, partiel |
| A4 promotion | PR #47 ouverte, non fusionnée, aucun déploiement | PR #47 | configuré |
| A5 retour arrière | Non exécuté, autorisation du propriétaire requise | [cd](evidence/cd/README.md) | non exécuté |
| A6 protection de branche | Constat : aucune protection. Réglages documentés | [human-actions](human-actions.md) | non exécuté |
| B1 revue IA | Exécutée sur #48, injection résistée, repli Nova Lite | [ai-pipeline](evidence/ai-pipeline/README.md) | exécuté (modèle principal inaccessible) |
| B2 code généré par IA | Politique et preuve documentées | [ai-generated-code](ai-generated-code.md) | documenté |
| B3 tests LLM adverses | 18 réussis sur staging | [llm](evidence/llm/README.md) | exécuté |
| B4 Dependabot, SECURITY.md, matrice Tier 2 | Fichiers ajoutés, première exécution Dependabot attendue | [tier2-matrix](tier2-matrix.md) | configuré |
| B5 exports AWS | Exports en lecture seule anonymisés, captures manuelles à faire | [exports](evidence/exports/README.md) | exécuté |
| B6 performance | Mesures extraites de gh, limites signalées | [performance](evidence/performance/README.md) | exécuté (partiel) |
| B7 OWASP et architecture | Cartographie et schémas, seule l’existence des chemins est vérifiée | docs ; [API Top 10 2023](../backend/owasp-api-top10-2023.md), [Mobile Top 10 2024](../mobile/owasp-mobile-top10-2024.md) | documenté |
| B8 README racine | Étendu, commandes non exécutées | README.md | documenté |
| B9 | Aucun livrable identifié dans l’historique | n/a | non exécuté |

## Démonstration de cinq minutes

1. 0:00–0:40 — Montrer le Tableau 7 et les deux statuts de la matrice. Ouvrir STRIDE Web puis la correction CSP.
2. 0:40–1:35 — Montrer le refus Gitleaks et les deux résultats Semgrep de la branche jetable, y compris le chemin isolé.
3. 1:35–2:30 — Présenter les cinq cas négatifs de la fiche tests et comparer tar et sharp avant et après correction.
4. 2:30–3:20 — Comparer la chaîne CI bloquée et celle de staging réussie. Montrer les 200 protégés et la limite de corrélation du DAST.
5. 3:20–4:20 — Montrer la transition de l’alarme puis les neuf événements simulés. Expliquer pourquoi OIDC reste détecté.
6. 4:20–5:00 — Montrer la condition de restauration, le calendrier et les protections encore à valider. Aucun test perturbateur en séance.
