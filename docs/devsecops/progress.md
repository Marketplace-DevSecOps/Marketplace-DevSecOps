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
