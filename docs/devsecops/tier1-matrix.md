# Matrice Tier 1 — nouvelle évaluation du 21 décembre 2026

Les onze pratiques correspondent au [Tableau 7, p. 14 de Prates et Pereira](https://link.springer.com/content/pdf/10.1007/s10207-024-00914-z.pdf#page=14), vérifié directement. Point de départ distant develop `5121a7a318fe2a7a0e09493289805a2d1f89c7c5`, étiquette locale `tier1-start-5121a7a`. Colonne initiale selon l’audit du 20/12 sur 29524e5.

**11/11 validées (mise à jour du 22/12/2026, voir la section « Clôture du 22/12/2026 »).** [X] exige une réalisation vérifiée. [~] indique une preuve ou une action encore nécessaire. [ ] signifie absent et [?] invérifiable. Une configuration seule ne suffit pas : chaque `[X]` renvoie à une exécution ou une fusion observée. Les points encore ouverts restent suivis dans les [interventions humaines](human-actions.md).

| Avant | Pratique | Outil et étape | Détection, remédiation et vérification | État |
|---|---|---|---|---|
| `[~]` | [SAST](evidence/sast/README.md) | Semgrep, ESLint et SonarCloud sur push et PR | Blocage puis réussite sur la démo (186f4c0). Porte SonarCloud develop `OK` (API du 22/12, couverture du nouveau code 80,3 %) après le correctif S7727 de la [PR #68](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/68). SonarCloud vert sur les PR (ex. [#70](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/70)). [Semgrep ERROR vert](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50908516159/job/157146859107) sur develop 543c98a. Sept alertes Terraform acceptées (WONTFIX) par le propriétaire. | `[X]` |
| `[~]` | [DAST](evidence/dast/triage.md) | ZAP authentifié après déploiement, ZAP passif quotidien | [Run 50910910758](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50910910758) (tentative 2) : 0 High, 1 Medium accepté (CloudFront), 150 Low « Content-Type » dont 146 appariés un à un aux blocages WAF et 4 refus CloudFront, 1 Low outillage (image ZAP, PR dédiée), 4 informatifs. Routes protégées en 200, aucun appel assistant. Liste d’exceptions vide. ZAP quotidien vert ([run 50937972870](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50937972870), dispatch manuel). | `[X]` |
| `[X]` | [Automated Security Testing](evidence/tests/README.md) | Vitest et Jest dans la CI | Échecs bloquants observés. Régression locale sur PostgreSQL vierge, Web et mobile réussis. | `[X]` |
| `[X]` | [Vulnerability Scanning](evidence/scanning/README.md) | npm audit, Trivy et ECR aux builds et à la publication | tar et sharp corrigés. Le 21/12, trois nouveaux avis HIGH sont détectés en CI : plist GHSA-rwwr-mcmf-whxp, parse5 GHSA-wp8c-jm64-5g84 et mysql2 GHSA-f763-mv98-7rv9. Ils sont corrigés par overrides dans les PR [#69](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/69) et [#70](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/70). SCA verte sur develop et staging. | `[X]` |
| `[ ]` | [Continuous Monitoring](evidence/monitoring/README.md) | CloudTrail, CloudWatch, SNS et contrôles quotidiens | Incident réel : alarme `ec2-cpu-high` à 17:51:54 UTC le 21/12, [rapport](evidence/monitoring/incident-2026-12-21-patch-scan.md), correction par la [PR #64](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/64). Filtre CIS 4.1 appliqué à 13:40 UTC. L’alarme est gardée stricte (décision (a)), avec bruit Config documenté et procédure de triage. Surveillance quotidienne verte sur develop : [run 50937972870](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50937972870), **dispatch manuel**. Première exécution planifiée attendue à 04:17 UTC le 22/12, pas encore observée. | `[X]` |
| `[X]` | [Continuous Integration](evidence/ci/README.md) | Actions CI sur push et PR, barrière avant AWS | Blocage réel : la [CI staging 50903384644](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50903384644) (SCA en échec) arrête le [déploiement 50903384704](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50903384704) au job « Require shared CI… » : rien n’est publié. Correctif #70, promotion #71, puis [CI staging 50910910724](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50910910724) verte. | `[X]` |
| `[~]` | [Threat Modeling](threat-models.md) | STRIDE en conception et revue | Inventaire des cinq périmètres. CSP et types MIME corrigés dans b12a63b, 9 tests serveur réussis. | `[X]` |
| `[~]` | [Shift Left Security](evidence/shift-left/README.md) | Gitleaks et ESLint avant commit, CI sur PR | Hook facultatif 288fa3d. Témoin bloqué, index propre et changements réels acceptés, CI indépendante. | `[X]` |
| `[~]` | [Collaboration](evidence/collaboration/README.md) | Suivi GitHub et synchronisation | Huit tickets neutres assignés et reliés à la PR #44. État et étiquettes vérifiés par API. | `[X]` |
| `[~]` | [Continuous Deployment](evidence/cd/README.md) | ECR, SSM, smoke test et restauration | Retour arrière automatique réel par le [run 50910910758](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50910910758). À la tentative 1, le smoke test CloudFront échoue (`/assistant/chat` 503, panne passagère du fournisseur). La restauration SSM remet alors 5121a7a avec une santé locale OK (22:22:40 UTC). La tentative 2 redéploie 113ae54 : smoke OK puis DAST OK. La démonstration [#43](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/43) est remplacée (laissée ouverte en brouillon). | `[X]` |
| `[~]` | [Code Review](evidence/review/README.md) | CODEOWNERS, checklist de PR et protection de branche | Protection active sur develop et staging : 1 approbation, revues périmées rejetées, enforce_admins, 13 contrôles requis ([exports](evidence/review/)). Effet observé : neuf PR approuvées par anasIRISI avant fusion (#62, #63, #64, #65, #66, #68, #69, #70, #71). Sur #66, une approbation a été rejetée automatiquement après un nouveau push. | `[X]` |

Les liens de chaque pratique mènent aux preuves, y compris les exécutions historiques sur les composants inchangés. Voir aussi [régression et audits locaux](evidence/tests/local.md), [branche de travail](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/tree/feature/tier1-completion) et [journal](progress.md). La [PR #44](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/44) est fusionnée dans develop. [#43](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/43) reste en brouillon. Confirmation humaine du Tableau 7 en attente dans #39. Aucun déploiement depuis la branche.

## Clôture du 22/12/2026

Les cinq pratiques partielles passent à `[X]` sur preuve vérifiée avec `gh` (et AWS en lecture seule). Aucun contrôle n’a été affaibli : aucun seuil, aucune exclusion de filtre, aucune exception ZAP ni Gitleaks élargie dans ce lot.

| Pratique | Preuve décisive | Vérification |
|---|---|---|
| SAST | Porte SonarCloud develop OK, Semgrep ERROR vert, #68 | API SonarCloud `project_status`, `gh run view 50908516159` |
| DAST | 0 High, triage complet du run 50910910758 | `gh api …/attempts/2/jobs`, rapports `zap-reports`, Logs Insights WAF et app |
| Continuous Monitoring | Incident #64, décision CIS 4.1 (a), surveillance quotidienne verte | `describe-alarm-history`, `gh run view 50937972870` |
| Continuous Deployment | Retour arrière automatique réel | `gh api …/attempts/1/jobs`, `aws ssm list-command-invocations` |
| Code Review | Neuf PR approuvées par un tiers sous protection | `gh pr view N --json reviews,mergedBy,mergedAt` |

Restent ouverts sans effet sur le score : la première exécution planifiée (cron 04:17 UTC) de la surveillance quotidienne, la mise à jour de l’image ZAP (10116), la clôture du ticket #46 et la confirmation indépendante du Tableau 7 (#39).

## Résultats de la nuit du 21/12/2026 (historique)

À ce moment, le score Tier 1 restait 6/11 : aucune pratique ne changeait de statut, faute de preuve complète.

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
