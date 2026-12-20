# Plan de la couche AWS

**Statut : I5 termin� (audit, supervision, conformit�). Rien n'a �t� appliqu� sur AWS. Soutenance : jeudi 2026-12-24.**

Ce plan suit les t�ches de la couche AWS (code et documentation uniquement). Chaque t�che fait l'objet d'un commit d�di�, coch� dans ce m�me commit.

- [x] **I0** Script de pr�flight en lecture seule (`infra/scripts/preflight.ps1`) et ce plan
- [x] **I1** Squelette `infra/`, `.gitignore` Terraform, README, pile `infra/bootstrap` (bucket d'�tat)
- [x] **I2** R�seau, EC2, groupe de s�curit�, SSM, r�le d'instance, KMS, param�tres SSM, script de bootstrap
- [x] **I3** CloudFront, WAF (us-east-1), en-t�tes de s�curit�, journalisation
- [x] **I4** ECR, fournisseur OIDC GitHub, r�le de d�ploiement
- [x] **I5** Audit, supervision, conformit� (CloudTrail, filtres CIS, SNS, Config, Budgets, politique de mots de passe, bucket de preuves, patch baseline, dashboard, flow logs)
- [x] **I6** Compose de d�ploiement, scripts de d�ploiement, v�rification du contrat d'environnement du backend
- [ ] **B1** Relaxation des quotas du backend par variables d'environnement (uniquement si n�cessaire)
- [ ] **W1** Workflow `deploy-aws.yml`
- [ ] **W2** Workflow `iac-security.yml`
- [ ] **D1** Architecture, matrice des contr�les, mod�le de menaces cloud
- [ ] **D2** Runbook d'incident et politiques de s�curit�
- [ ] **D3** Runbook, co�ts et d�mant�lement, script de d�mo, script de teardown, lien dans l'index
- [ ] **V1** Passe de v�rification

## Contraintes connues du compte

- Une SCP d'organisation restreint les r�gions : `eu-north-1` pour le r�gional, `us-east-1` uniquement pour le WAF CloudFront et ses logs.
- GuardDuty, Security Hub, Inspector v2 et IAM Access Analyzer sont bloqu�s. Ils sont remplac�s par des filtres de m�triques CloudTrail, des alarmes et des r�gles EventBridge.
- `infra/scripts/preflight.ps1` reproduit ces sondes et sert de preuve : � lancer avant tout `terraform apply`.
