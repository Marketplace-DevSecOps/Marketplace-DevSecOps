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
