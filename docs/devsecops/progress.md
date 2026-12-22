# Journal de reprise — nouveau, 21 décembre 2026

Branche feature/tier1-completion, develop distant vérifié à 5121a7a318fe2a7a0e09493289805a2d1f89c7c5, étiquette locale tier1-start-5121a7a. Audit initial non suivi dans Git, à conserver. Aucun déploiement autorisé.

## Point de départ

Audit précédent 3 [X], 7 [~], 1 [ ]. Docker et les deux bases sont opérationnels. GitHub WRITE, AWS en lecture disponible. Les trois audits npm ne signalent aucune HIGH ou CRITICAL. Requête Insights terminée, agrégats dans evidence/monitoring/denials.txt. À suivre, tester le filtre, mettre en place les contrôles, examiner les runs et lancer la régression finale. Actions externes dans human-actions.md. Pour reprendre, consulter git status -sb et git log --oneline tier1-start-5121a7a..HEAD.
21/12 — infra/main/audit.tf, evidence/monitoring/test_filter.py et denials.txt. Terraform fmt, init sans backend et validate réussis. TestMetricFilter renvoie exactement 2 à 8 sur 9 cas. Application non exécutée.

Après efc8145 — STRIDE et correctifs web, ESLint sans erreur, 94 tests réussis et build réussi. (docs/web/stride.md docs/devsecops/threat-models.md web/config.test.ts web/server.mjs web/server.test.mjs web/src/app/App.tsx web/src/services/api.ts)

Après b12a63b — 11 contrôles hors ligne réussis, nouvelle analyse requise après promotion. (.github/workflows/deploy-aws.yml .github/zap/hooks.py .github/zap/prepare_contract.py .github/zap/test_scope.py docs/devsecops/evidence/dast docs/devsecops/evidence/cd)

Après c36568d — Actionlint réussi, Gitleaks bloque le témoin. Démonstration distante à réaliser. (.github/workflows/sast.yml .github/semgrep.yml backend/eslint.web.mjs .githooks docs/devsecops/evidence/shift-left)

Après 288fa3d — Contrôles quotidiens configurés, non exécutés. Valider après fusion sur develop. (.github/workflows/scheduled-security.yml .github/zap/baseline.yaml .github/CODEOWNERS .github/pull_request_template.md .githooks/pre-commit)

Après 6ff5b98 — Run 50714435239, utilisateur root dans la cible ci. Passage à UID 1001, diagnostics de parsing limités aux chemins vérifiés. Actionlint réussi. IaC 50714435063 réussi. Plan 0 ajout, 4 modifications, 0 suppression. Aucun apply. (.github/semgrep.yml .github/workflows/sast.yml .github/workflows/deploy-aws.yml backend/dockerfile backend/src/contracts/openapi.yaml docs/devsecops/evidence/monitoring/README.md)

Après 186f4c0 — Suite PostgreSQL vierge 1295 réussis et 1 ignoré, temps réel 35, web 94, mobile 484. SAST vert 50714965108. Démo cf27659 rouge 50715095165 puis effaf84 vert 50715207871. Tableau 7 confirmé page 14. Tickets publics bloqués. Reste à publier la matrice et le bilan. (.gitattributes docs/backend/team-sync.md docs/devsecops/human-actions.md docs/devsecops/evidence/ci docs/devsecops/evidence/tests docs/devsecops/evidence/scanning docs/devsecops/evidence/sast docs/devsecops/evidence/collaboration docs/devsecops/evidence/review)

## Reprise — 21/12/2026

Bilan [X] 03, 04, 06, 07, 08. [~] 01, 02, 05, 09, 10, 11. Détail de chaque preuve dans tier1-matrix.md et evidence/. Historique des fichiers par jalon ci-dessus et inventaire exact par git diff --name-status tier1-start-5121a7a..HEAD. Vérifier le dernier hash avec git rev-parse HEAD.

- efc8145 filtre Config et simulation, b12a63b Web, c36568d ZAP, 288fa3d SAST et hook, 6ff5b98 calendrier et revue, 186f4c0 CI non privilégiée, 59fbbe0 preuves locales et distantes.
- Ne pas relancer la démonstration. Branche demo/sast-block nettoyée et identique à 186f4c0. Ne pas fusionner. Le test Prisma standard reste non exécuté après refus du reset, suite validée avec migrations sur instance jetable. Résultats dans evidence/tests/local.md.
- Plan distant non appliqué. Vérifier en premier les trois écarts non liés au filtre. Pas de déploiement ni de rollback. Les quatre brouillons de tickets sont privés, hors dépôt, fichier tier1-tickets.md dans le dossier de visualisations de la session. La publication publique avec assignations a été refusée par la revue automatique.
- Prochaine étape, vérifier la dernière exécution avec gh run list -b feature/tier1-completion -w sast.yml -L 1, puis suivre human-actions.md pour les revues, SonarCloud, les règles, la validation du cron après fusion dans develop, la vérification DAST après promotion et le retour arrière autorisé. Aucune action humaine présumée accomplie.

Après 59fbbe0 — Matrice et audit actualisés. 5/11 validées. Liens locaux contrôlés, aucun lien cassé. (DEVSECOPS_AUDIT.txt docs/devsecops/tier1-matrix.md)

## Phase A — reprise du 21 décembre 2026

Départ d333d26. Aucune PR de la branche au contrôle initial. develop et staging à 5121a7a. Tableau 7 déjà vérifié dans le PDF. Confirmation indépendante demandée à Mohamed.
- A3. Tickets de coordination #35 à #42 créés avec des descriptions neutres. Les brouillons privés précédents restent hors diffusion.
- A4. Voir evidence/monitoring/plan-phase-a.md. Plan 0/4/0, aucune substitution. Apply non exécuté, S3 hors périmètre et deux documents de politique inconnus. Observation après réglage non exécutée.
- A5. Une tentative de dispatch sur feature/tier1-completion, HTTP 404 sur la branche par défaut. Workflow, déduplication en ligne et cron non exécutés. Reprendre après fusion.
- Démonstration limitée à la préparation. Brouillon https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/43 sur staging, 27e3b83, une insertion et syntaxe Bash vérifiée. Aucune demande de fusion. Aucune exécution.

Après d333d26 — Phase A1. Installation initiale bloquée par esbuild actif sous Windows. Dépendances restaurées, npm ci en copie propre, lint, 94 tests et build réussis. Hook indexé et actionlint réussis. Déclencheur démo retiré. (backend/eslint.web.mjs web/eslint.config.js web/package.json web/package-lock.json .githooks/lint.mjs .github/workflows/sast.yml docs/devsecops/evidence/sast/README.md docs/devsecops/evidence/shift-left/README.md docs/devsecops/evidence/monitoring/plan-phase-a.md)

A2 — 51c75fd publié, PR https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/44 vers develop. Revue demandée à erraguibiabdelilah, vérifiée par API. CI 50718495938 en cours au dépôt. Huit affectations security vérifiées. Collaboration [X], total 6/11.

A4 et A5 — historique AWS actualisé sans déclenchement, dernier retour à OK à 03:05 UTC sous l’ancien filtre. Script de déduplication testé hors ligne, une création et une mise à jour simulées pour chacune des trois catégories. Aucune seconde tentative de dispatch.

A2 — CI de la PR #44 sur 51c75fd. Migrations, tests et téléversement de couverture réussis dans le job 156505068053, artefact backend-coverage de 16 764 octets. Règles ESLint identiques, liens vérifiés, seules sections Tier 1 et synthèse de l’audit modifiées. Le brouillon #43 reste sans demande de revue.

Sonar de PR non exécuté, étape skipped confirmée sur 156506889545. Le succès de la revue mobile ne valide pas la Quality Gate. Suivi #35 pour Abdelilah.

## Point de relève du 21 décembre 2026

PHASE A terminée, en attente: approbation d'Abdelilah sur la PR https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/44 et fusion par Mohamed.

Score 6/11. Validées 03, 04, 06, 07, 08, 09. Partielles 01, 02, 05, 10, 11. Sur 51c75fd, 26 contrôles de PR réussis, URL dans evidence/ci/README.md. Le brouillon #43 a aussi 26 contrôles réussis, sans déploiement. Les derniers changements sont documentaires. Pour la révision courante, lire gh pr checks 44 et git log -1 --oneline. Aucune fusion automatique.

- Abdelilah, examiner en premier backend/dockerfile et la preuve de couverture, les contrôles et les fichiers de workflow de #44. Traiter #35 et #36. Approuver seulement après revue indépendante satisfaisante.
- Mohamed, confirmer séparément le Tableau 7 dans #39. Vérifier la revue et les contrôles sur le dernier SHA avant de fusionner #44. Ne pas appliquer le plan de phase A. Voir evidence/monitoring/plan-phase-a.md.

### Phase B après fusion uniquement

1. Vérifier gh pr view 44 --json state,mergeCommit puis la CI du SHA de develop. Lancer gh workflow run scheduled-security.yml --ref develop et relever son URL, la prochaine exécution de 04:17 UTC et le comportement du suivi #42. Distinguer le test simulé des résultats réels.
2. Ouvrir la PR develop vers staging avec la commande de human-actions.md. Demander la revue d’Abdelilah puis confier la fusion à Mohamed ou un mainteneur autorisé. Jamais de push direct. Surveiller gh run list -w deploy-aws.yml -b staging puis gh run watch <id>. En cas d’échec, correctif via PR vers develop.
3. Pour #37, conserver les totaux des deux rapports ZAP, les routes protégées, la preuve d’exclusion assistant et la corrélation WAF/application selon evidence/dast/triage.md. Ne rien exclure globalement.
4. Le brouillon #43 reste suspendu. Après nouvelle autorisation et disponibilité du relecteur de récupération, appliquer la procédure de evidence/cd/README.md via PR et contre-PR vers staging. Ne jamais intégrer la modification de démonstration à develop.
5. Vérifier les conditions de clôture de chaque fiche, joindre les preuves puis mettre à jour la matrice et uniquement les deux sections prévues de l’audit. Après la soutenance, Mohamed pourra retirer demo/sast-block.

Après 51c75fd — Dossier de preuve et relève mis à jour. Consulter les contrôles du dernier commit avant toute fusion. (DEVSECOPS_AUDIT.txt docs/backend/team-sync.md docs/devsecops/evidence/cd/README.md docs/devsecops/evidence/ci/README.md docs/devsecops/evidence/collaboration/README.md docs/devsecops/evidence/monitoring/README.md docs/devsecops/evidence/review/README.md docs/devsecops/human-actions.md docs/devsecops/tier1-matrix.md)

## Suivi Web, ticket #41 — 21 décembre 2026

Corrections des messages d’inscription et de connexion, du renouvellement, des routes protégées, des annonces retirées, des liens paginés, de la recherche et de la reprise réseau. Voir evidence/tests/web-parity.md et web-parity.json. 104 tests Web, lint et build réussis. Edge 8/8, services Web 6/6 et contrôles backend 27/27 sur PostgreSQL 16 jetable. S3 et Gemini réels non exécutés dans cette campagne. Le registre web/docs/WEB_REMAINING_RISKS.md distingue les validations locales des contrôles de staging.

Les résultats de CI sur 8beea2a concernent la révision précédente. Consulter gh pr checks 44 sur le nouveau SHA. La revue d’Abdelilah puis la fusion autorisée par Mohamed restent requises. La procédure de phase B reste inchangée.

## Nuit du 21 décembre 2026 — branche feature/final-deliverables

Base develop ca61de0 (#44 et #45 fusionnées). Score Tier 1 inchangé, 6/11 : validées 03, 04, 06, 07, 08, 09 ; partielles 01, 02, 05, 10, 11. Détail dans [tier1-matrix.md](tier1-matrix.md).

- A1. Filtre CIS 4.1 appliqué seul à 13:40 UTC (plan ciblé 0/1/0, [apply-a1](evidence/monitoring/apply-a1.md)). L’alarme reste horaire à cause d’autres refus Config ([a1-late-check](evidence/monitoring/a1-late-check.md)). Exécuté, non validé.
- A2. Deux dispatchs de scheduled-security.yml sur develop ([50813837557](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50813837557), [50817837926](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50817837926)) : npm et trivy réussis, zap en échec (racine staging 404), ticket #46 réutilisé. Correctif d’URL de départ non encore exécuté sur develop. Cron de 04:17 UTC non observé.
- A3. SonarCloud analyse les PR depuis #45. API publique : porte du projet OK (couverture du nouveau code 81,7 %), sept alertes en WONTFIX. Les PR #47 et #48 ont une porte en échec (couverture du nouveau code), voir [sonarcloud-pr](evidence/sonarcloud-pr.md). Aucun seuil modifié.
- A4. PR de promotion #47 develop vers staging ouverte, non fusionnée. Aucun déploiement. Contrôles de #47 en réussite sauf SonarCloud et le job SAST associé.
- A5. Retour arrière non exécuté, autorisation du propriétaire requise ([cd](evidence/cd/README.md)).
- A6. develop et staging non protégées (lecture seule de l’API). Réglages consignés dans human-actions.md, rien modifié.
- B1 à B8. Revue IA validée sur #48 avec le modèle de repli ([ai-pipeline](evidence/ai-pipeline/README.md)), politique de code généré par IA, tests adverses LLM 18/18 sur staging, Dependabot et SECURITY.md (configurés, non exécutés), exports AWS en lecture seule, mesures de performance, cartographie OWASP et architecture, README racine (commandes non exécutées). B9 : aucun livrable identifié dans l’historique.
- Voir [tier2-matrix.md](tier2-matrix.md) et DEVSECOPS_AUDIT.txt (Tier 1 et Tier 2).

## Clôture Tier 1 — 22 décembre 2026, branche docs/tier1-closure

Base develop 543c98a (#70 fusionnée). **Score 11/11** : les pratiques 01, 02, 05, 10 et 11 passent à `[X]`. Détail dans [tier1-matrix.md](tier1-matrix.md).

- Code Review : protection active depuis le 21/12, neuf PR approuvées par anasIRISI avant fusion (#62 à #66, #68 à #71). Voir [evidence/review](evidence/review/README.md).
- CI et scans : la SCA staging en échec (run 50903384644) bloque le déploiement 50903384704. Les correctifs #69 (plist) et #70 (parse5, mysql2), puis la promotion #71, ramènent la CI au vert ([ci](evidence/ci/README.md), [scanning](evidence/scanning/README.md)).
- CD : retour arrière automatique réel dans le run 50910910758, tentative 1. La tentative 2 redéploie avec succès ([cd](evidence/cd/README.md)). #43 est remplacée.
- DAST : 0 High. Les 150 Low « Content-Type » sont expliqués par le WAF (146) et CloudFront (4). Aucun appel assistant ([triage](evidence/dast/triage.md)).
- SAST : porte SonarCloud develop OK après #68, Semgrep ERROR vert ([sast](evidence/sast/README.md)).
- Monitoring : incident #64, décision CIS 4.1 option (a) documentée, surveillance quotidienne verte par dispatch manuel 50937972870 ([monitoring](evidence/monitoring/README.md)).
- Ouverts : premier cron de 04:17 UTC à relever, ticket #46 à clôturer sur preuve, image ZAP à mettre à jour (PR dédiée), Tableau 7 (#39), captures de console.
