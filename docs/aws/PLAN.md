# Plan de la couche AWS

**Statut : V1 terminé (passe de vérification : fmt, validate, Trivy, Checkov, actionlint, shellcheck, tests backend). Rien n'a été appliqué sur AWS. Soutenance : jeudi 2026-12-24.**

Ce plan suit les tâches de la couche AWS (code et documentation uniquement). Chaque tâche fait l'objet d'un commit dédié, coché dans ce même commit.

- [x] **I0** Script de préflight en lecture seule (`infra/scripts/preflight.ps1`) et ce plan
- [x] **I1** Squelette `infra/`, `.gitignore` Terraform, README, pile `infra/bootstrap` (bucket d'état)
- [x] **I2** Réseau, EC2, groupe de sécurité, SSM, rôle d'instance, KMS, paramètres SSM, script de bootstrap
- [x] **I3** CloudFront, WAF (us-east-1), en-têtes de sécurité, journalisation
- [x] **I4** ECR, fournisseur OIDC GitHub, rôle de déploiement
- [x] **I5** Audit, supervision, conformité (CloudTrail, filtres CIS, SNS, Config, Budgets, politique de mots de passe, bucket de preuves, patch baseline, dashboard, flow logs)
- [x] **I6** Compose de déploiement, scripts de déploiement, vérification du contrat d'environnement du backend
- [x] **B1** Relaxation des quotas du backend par variables d'environnement (uniquement si nécessaire)
- [x] **W1** Workflow `deploy-aws.yml`
- [x] **W2** Workflow `iac-security.yml`
- [x] **D1** Architecture, matrice des contrôles, modèle de menaces cloud
- [x] **D2** Runbook d'incident et politiques de sécurité
- [x] **D3** Runbook, coûts et démantèlement, script de démo, script de teardown, lien dans l'index
- [x] **V1** Passe de vérification

## Contraintes connues du compte

- Une SCP d'organisation restreint les régions : `eu-north-1` pour le régional, `us-east-1` uniquement pour le WAF CloudFront et ses logs.
- GuardDuty, Security Hub, Inspector v2 et IAM Access Analyzer sont bloqués. Ils sont remplacés par des filtres de métriques CloudTrail, des alarmes et des règles EventBridge.
- `infra/scripts/preflight.ps1` reproduit ces sondes et sert de preuve : à lancer avant tout `terraform apply`.
