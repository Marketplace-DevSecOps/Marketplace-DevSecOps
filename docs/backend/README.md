# Documentation du backend

Index de tous les documents de `docs/backend/`. Spécification de référence : [Khanfaf_ELKHANFAF.md](../responsibilities/Khanfaf_ELKHANFAF.md). Code : [`backend/`](../../backend/).

## Conception et contrats

| Document | Objet |
| --- | --- |
| [api-conventions.md](api-conventions.md) | Erreurs typées, DTO, pagination par curseur opaque et politique 404 des ressources privées. |
| [data-dictionary.md](data-dictionary.md) | Modèles de données et exposition de chaque champ par les endpoints. |
| [realtime-contract.md](realtime-contract.md) | Contrat Socket.IO de la messagerie tel que servi aujourd'hui par le backend. |
| [assistant-integration.md](assistant-integration.md) | Intégration de `POST /api/v1/assistant/chat` : base Mohamed, module modèle Abdelilah. |
| [session-policy.md](session-policy.md) | Politique de sessions, jetons de rafraîchissement et identifiants (API-01 à API-04). |
| [db-roles.md](db-roles.md) | Rôles PostgreSQL applicatif et de migration. |

## Sécurité

| Document | Objet |
| --- | --- |
| [security-matrix.md](security-matrix.md) | Matrice visiteur, A, B, C, admin, générée depuis les tests de sécurité. |
| [stride.md](stride.md) | Modèle de menaces STRIDE : flux, actifs, mitigation, test, risque résiduel. |
| [owasp-mapping.md](owasp-mapping.md) | Correspondance OWASP API 2023 et Web 2025 vers mesure, code, test et preuve. |
| [security-register.md](security-register.md) | Registre des résultats de scans locaux (Semgrep, gitleaks, npm audit) et leur tri. |
| [tier1-prates-pereira.md](tier1-prates-pereira.md) | Mapping Tier 1 Prates & Pereira : placeholder, source non fournie. |

## Exploitation, démonstration et clôture

| Document | Objet |
| --- | --- |
| [operations-guide.md](operations-guide.md) | Démarrage, configuration, migrations, diagnostic et arrêt de l'API en local. |
| [demo-script.md](demo-script.md) | Script de démonstration de soutenance (succès et refus) avec sorties réelles. |
| [acceptance-matrix.md](acceptance-matrix.md) | Critères des sections 13 et 15 : statut, preuve, écarts et état de la CI. |
| [team-sync.md](team-sync.md) | Vérification des apports Docker/CI (Abdelilah) et mobile (Anas) face au backend. |

## Preuves (`evidence/`)

| Fichier | Objet |
| --- | --- |
| [gitleaks-before.json](evidence/gitleaks-before.json) | Sortie gitleaks avant correctifs (expurgée). |
| [gitleaks-after.json](evidence/gitleaks-after.json) | Sortie gitleaks après correctifs. |
| [semgrep-before.json](evidence/semgrep-before.json) | Sortie Semgrep avant correctifs. |
| [semgrep-after.json](evidence/semgrep-after.json) | Sortie Semgrep après correctifs. |
| [npm-audit-before.json](evidence/npm-audit-before.json) | Sortie `npm audit` avant correctifs. |
| [npm-audit-after.json](evidence/npm-audit-after.json) | Sortie `npm audit` après correctifs. |

## Autres références

- Contrat HTTP : `backend/src/contracts/openapi.yaml`.
- Plan de travail : [ELKHANFAF_phases.md](../plan/ELKHANFAF_phases.md).

## Déploiement AWS (staging)

- [Plan de la couche AWS](../aws/PLAN.md) et [architecture](../aws/architecture.md).
- [Runbook d'exploitation](../aws/RUNBOOK.md) : installation, déploiement, capture des preuves.
- [Script de démonstration](../aws/DEMO-SCRIPT.md) : soutenance du 2026-12-24.
- [Coûts et démantèlement](../aws/cost-and-teardown.md) : estimation et procédure de teardown (infra/scripts/teardown.ps1).
- [Matrice des contrôles](../aws/security-controls-matrix.md), [modèle de menaces cloud](../aws/threat-model-cloud.md), [runbook d'incident](../aws/incident-response-runbook.md).
