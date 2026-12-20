# Matrice des contrôles de sécurité AWS

Référence des pratiques : Prates et Pereira (Tier 1 obligatoire, Tier 2 optionnel). Règle d'audit du projet : un contrôle ne compte que s'il a été **exécuté** et **validé** avec une preuve.

**Statut honnête : aucun contrôle ci-dessous n'a été exécuté sur AWS. Tous sont au mieux « configurés » (code écrit). Les colonnes « Exécuté » et « Validé » valent donc « Non » tant que la preuve n'est pas capturée.**

Légende : **Configuré** = présent dans le code du dépôt. **Exécuté** = le contrôle a tourné réellement (apply, run de workflow). **Validé** = son effet a été constaté et sauvegardé. Notation : Oui / Non. Les contrôles de pur code local (vérifiables sans AWS) sont signalés dans la colonne « Preuve ».

Variables utilisées dans les commandes : `$REGION=eu-north-1`, `$ACCOUNT=$(aws sts get-caller-identity --query Account --output text)`, `$NAME=marketplace-staging`.

## 1. Matrice

| # | Contrôle | Pratique Tier 1 | Pratique Tier 2 | Configuré | Exécuté | Validé | Preuve à capturer (commande) |
|---|---|---|---|---|---|---|---|
| 1 | Terraform pour toute l'infrastructure (`infra/bootstrap`, `infra/main`), état S3 chiffré, versionné, verrouillage natif | CI | IaC, Configuration Management | Oui | Non | Non | `terraform plan -out tfplan` puis `terraform show -no-color tfplan > plan.txt` ; `aws s3api get-bucket-versioning --bucket <bucket-etat>` |
| 2 | Contrôles IaC en CI : `terraform fmt`, `validate`, tflint, Trivy config, Checkov (`iac-security.yml`) | Automated Security Testing, Shift Left, CI, Vulnerability Scanning | IaC, Continuous Compliance | Oui | Non (workflow jamais lancé) | Non | `gh run list --workflow iac-security.yml` ; `gh run download <id>` (artefacts) |
| 3 | Rôle de déploiement OIDC `marketplace-deploy`, confiance sur `aud` et `sub` exact (branche `staging`), sans clé stockée | CD | IAM, Secrets Management | Oui | Non | Non | `aws iam get-role --role-name marketplace-deploy --query Role.AssumeRolePolicyDocument` ; étape `configure-aws-credentials` du run |
| 4 | Permissions du rôle de déploiement limitées : ECR d'un seul dépôt, SSM SendCommand sur 1 instance + 1 document, S3 put sur le bucket de preuves, invalidation d'une distribution, pas de `kms:Decrypt` | CD | IAM, Security Policies | Oui | Non | Non | `aws iam get-role-policy --role-name marketplace-deploy --policy-name $NAME-deploy` |
| 5 | Rôle d'instance de moindre privilège (lecture de ses paramètres SSM, pull ECR du dépôt, écriture de logs) + `AmazonSSMManagedInstanceCore` | CD | IAM, Environment Hardening | Oui | Non | Non | `aws iam list-attached-role-policies --role-name $NAME-instance` ; `aws iam get-role-policy --role-name $NAME-instance --policy-name $NAME-instance` |
| 6 | Secrets générés par Terraform, stockés en SecureString SSM chiffré par une clé KMS client avec rotation | CD | Secrets Management | Oui | Non | Non | `aws ssm describe-parameters --parameter-filters Key=Path,Values=/marketplace/staging --region $REGION` ; `aws kms get-key-rotation-status --key-id alias/$NAME-secrets` |
| 7 | Instance durcie : IMDSv2 obligatoire, EBS chiffré, pas de clé SSH ni de port 22, accès SSM seul | Continuous Deployment | Environment Hardening | Oui | Non | Non | `aws ec2 describe-instances --query "Reservations[].Instances[].MetadataOptions"` ; `aws ec2 describe-security-groups --group-ids <sg>` |
| 8 | Réseau minimal : VPC dédié, pas de NAT ni de LB, entrée 80 depuis la liste de préfixes CloudFront seulement, SG par défaut vidé | CD | Environment Hardening | Oui | Non | Non | `aws ec2 describe-security-groups --filters Name=group-name,Values=$NAME-app` ; `aws ec2 describe-nat-gateways` (résultat vide attendu) |
| 9 | WAFv2 sur CloudFront (règles gérées, limite de débit), journalisé dans `aws-waf-logs-*` | Continuous Monitoring | Environment Hardening, Logging | Oui | Non | Non | `aws wafv2 get-web-acl --scope CLOUDFRONT --region us-east-1 --name $NAME-cloudfront --id <id>` ; sonde SQLi : `curl -i "https://<cf>/api/products?q=1' OR '1'='1"` (403 attendu) |
| 10 | CloudFront : HTTPS imposé, en-têtes de sécurité (HSTS, nosniff, frame deny, referrer) | CD | Environment Hardening | Oui | Non | Non | `curl -sI https://<cf>/ \| findstr /i "strict-transport x-content x-frame referrer"` |
| 11 | CloudTrail (multi-région pour recevoir les événements IAM/root/console émis en us-east-1, événements globaux, validation des fichiers) vers S3 privé chiffré et vers CloudWatch Logs | Continuous Monitoring | Logging, Security Auditing | Oui | Non | Non | `aws cloudtrail get-trail-status --name $NAME-trail` ; `aws cloudtrail validate-logs --trail-arn <arn> --start-time <ISO>` |
| 12 | 11 filtres de métriques et alarmes de type CIS (root, connexion sans MFA, échecs de connexion, appels non autorisés, IAM, SG, NACL, routes, CloudTrail, S3, KMS) vers SNS | Continuous Monitoring | Security Auditing, Security Incident Management | Oui | Non | Non | `aws cloudwatch describe-alarms --alarm-name-prefix $NAME-cis- --query "MetricAlarms[].[AlarmName,StateValue]"` ; provoquer un appel refusé (AccessDenied) avec un utilisateur sans droit, puis lire l'e-mail SNS |
| 13 | Règles EventBridge (réseau, KMS, CloudTrail, S3, non-conformité Config) vers SNS | Continuous Monitoring | Security Incident Management | Oui | Non | Non | `aws events list-rules --name-prefix $NAME` |
| 14 | AWS Config : enregistreur limité + 8 règles gérées (MFA racine, MFA IAM, S3 public, S3 SSL, IMDSv2, volumes chiffrés, SSH, CloudTrail) | Continuous Monitoring | Continuous Compliance | Oui | Non | Non | `aws configservice describe-compliance-by-config-rule` ; `aws configservice get-compliance-summary-by-resource-type` |
| 15 | Alarmes d'exploitation : statut EC2, CPU > 80 % pendant 10 min, 401 répétés, 429 répétés (RISK-01) | Continuous Monitoring | Logging, Security Incident Management | Oui | Non | Non | `aws cloudwatch describe-alarms --alarm-name-prefix $NAME- --query "MetricAlarms[].AlarmName"` ; provoquer 11 échecs de connexion puis `aws cloudwatch describe-alarm-history` |
| 16 | Tableau de bord CloudWatch (EC2, CloudFront, WAF) | Continuous Monitoring | Logging | Oui | Non | Non | `aws cloudwatch get-dashboard --dashboard-name $NAME-overview` ; capture d'écran |
| 17 | VPC Flow Logs vers CloudWatch Logs (7 jours) | Continuous Monitoring | Logging | Oui | Non | Non | `aws ec2 describe-flow-logs` ; `aws logs describe-log-groups --log-group-name-prefix /marketplace/staging` |
| 18 | Patch Manager : baseline AL2023, association de scan, fenêtre de maintenance d'installation | Continuous Monitoring | Patch Management, Continuous Compliance | Oui | Non | Non | `aws ssm describe-instance-patch-states --instance-ids <id>` ; `aws ssm describe-maintenance-window-executions --window-id <id>` |
| 19 | Pipeline d'image : build, Trivy bloquant HIGH/CRITICAL, SBOM CycloneDX, ECR tags immuables et scan à l'envoi, cosign sans clé (meilleur effort) | Vulnerability Scanning, Automated Security Testing, CI, CD | SCA, Patch Management | Oui | Non | Non | artefacts du run `deploy-aws.yml` ; `aws ecr describe-image-scan-findings --repository-name marketplace-backend --image-id imageTag=<sha>` |
| 20 | Déploiement automatisé par SSM, smoke test via CloudFront, retour arrière automatique | CD | Configuration Management | Oui | Non | Non | logs du job `deploy` ; `aws ssm list-command-invocations --details` |
| 21 | DAST authentifié : ZAP API (OpenAPI) + scan actif sur l'URL de staging, seuil bloquant HIGH hors liste d'exceptions justifiée | DAST, Automated Security Testing | Penetration Testing | Oui | Non | Non | artefact `zap-reports` ; `aws s3 ls s3://$NAME-evidence-$ACCOUNT-$REGION/<sha>/zap/` |
| 22 | Bucket de preuves (versionné, chiffré, privé) pour Trivy, ZAP, SBOM sous `<git-sha>/` | Continuous Monitoring | Security Auditing, Continuous Compliance | Oui | Non | Non | `aws s3 ls s3://$NAME-evidence-$ACCOUNT-$REGION/ --recursive` |
| 23 | Politique de mots de passe IAM | Collaboration (hygiène d'accès) | IAM, Security Policies | Oui | Non | Non | `aws iam get-account-password-policy` |
| 24 | AWS Budgets (50 / 80 / 100 %) | Continuous Monitoring | Risk Assessment | Oui | Non | Non | `aws budgets describe-budgets --account-id $ACCOUNT` |
| 25 | Modèle de menaces STRIDE cloud et pipeline | Threat Modeling | Risk Assessment | Oui (document : `threat-model-cloud.md`) | Sans objet (document, pas un contrôle exécutable) | Non (revue par l'équipe à faire) | `git log -- docs/aws/threat-model-cloud.md` |
| 26 | Vérification des préconditions du compte (SCP, régions, MFA, budget) | Shift Left | Security Auditing | Oui (`infra/scripts/preflight.ps1`) | Non | Non | `pwsh infra/scripts/preflight.ps1 *> preflight.txt` |

Remarques :

- Les contrôles 2, 19 et 21 reposent sur des workflows qui ne tourneront qu'après le premier push sur `staging` ou un `workflow_dispatch`, une fois le rôle OIDC créé par `terraform apply`.
- Les pratiques Tier 1 Code Review, SAST et Collaboration ne dépendent pas d'AWS : elles sont couvertes par le pipeline existant (`ci.yml`, `cd.yaml`) et ne sont pas réévaluées ici.
- La ligne 25 est un document : il existe, mais sa validation (revue par l'équipe) reste à faire.

## 2. Services indisponibles à cause de la SCP d'organisation

La SCP de l'organisation (hors contrôle de l'équipe) bloque ces services dans toutes les régions. Aucune ressource correspondante n'est créée, même derrière un drapeau. Ils sont recommandés en production.

| Service bloqué | Rôle normal | Mitigation utilisée à la place | Écart restant |
|---|---|---|---|
| Amazon GuardDuty | Détection de menaces (comptes, EC2, DNS, flow logs) | Filtres CloudTrail de type CIS + alarmes, règles EventBridge, alarmes 401/429 sur les logs applicatifs | Pas de détection par apprentissage ni de renseignement sur les menaces ; seulement des motifs connus |
| AWS Security Hub | Agrégation et score de conformité (CIS, FSBP) | AWS Config (8 règles), tableau de bord CloudWatch, la présente matrice de contrôles | Pas de score consolidé ni de normes CIS automatisées |
| Amazon Inspector v2 | Scan continu des vulnérabilités EC2, ECR, Lambda | Trivy bloquant dans le pipeline, scan à l'envoi d'ECR, SBOM, Patch Manager | Pas de scan continu de l'instance en exécution |
| IAM Access Analyzer | Détection des accès externes et analyse des politiques | Revue manuelle des politiques IAM, règles Config (S3 public), Trivy et Checkov sur les politiques Terraform | Pas de détection automatique des accès inter-comptes |

Autres limites de région liées à la SCP : `us-east-1` n'autorise que Logs, CloudWatch et WAFv2 (portée CLOUDFRONT). SNS y est bloqué : les alarmes CloudFront et WAF n'ont pas de notification (tableau de bord seulement).
