# Runbook d'exploitation AWS (staging)

Ce document liste, dans l'ordre, ce que l'opérateur (Mohamed, avec l'orchestrateur) exécute de l'installation au démantèlement. **Rien de ce qui suit n'a encore été exécuté** : chaque étape indique la preuve à capturer. Les blocs sont en PowerShell, depuis la racine du dépôt.

Variables utilisées partout :

```powershell
$REGION = 'eu-north-1'
$NAME = 'marketplace-staging'
$ACCOUNT = aws sts get-caller-identity --query Account --output text
```

Échéances : soutenance jeudi 2026-12-24. Appliquer au plus tard le lundi soir pour avoir deux jours de répétition.

## 0. Prérequis (une seule fois)

| # | Action | Vérification |
| --- | --- | --- |
| 0.1 | Activer le MFA du compte root (console AWS, Security credentials) | `aws iam get-account-summary --query "SummaryMap.AccountMFAEnabled"` renvoie `1` |
| 0.2 | Activer le MFA de l'utilisateur IAM `Mohamed` | `aws iam list-mfa-devices --user-name Mohamed` |
| 0.3 | Créer une alerte de coût de secours dans la console (Billing > Budgets), indépendante de Terraform | `aws budgets describe-budgets --account-id $ACCOUNT` |
| 0.4 | Région par défaut du CLI | `aws configure set region eu-north-1` |
| 0.5 | Outils : Terraform >= 1.10, AWS CLI v2, Docker, `gh` | `terraform version ; aws --version` |

Le compte appartient à une organisation dont la SCP limite les régions et bloque GuardDuty, Security Hub, Inspector et IAM Access Analyzer. Ce n'est pas modifiable par l'équipe (voir `security-controls-matrix.md`).

## 1. Préflight (lecture seule)

```powershell
pwsh -File infra/scripts/preflight.ps1 -OutFile preflight-evidence.txt
```

Attendu : `eu-north-1` ALLOWED pour EC2, SSM, ECR, CloudTrail, Config, KMS, SNS, WAFv2 régional ; `us-east-1` ALLOWED seulement pour logs, cloudwatch, wafv2 CLOUDFRONT. Le fichier est masqué (identifiant de compte remplacé). **Preuve** : `preflight-evidence.txt` (à ne pas committer sans relecture).

## 2. Bootstrap : bucket d'état

```powershell
cd infra/bootstrap
terraform init
terraform plan -out bootstrap.tfplan      # relire avant d'appliquer
terraform apply bootstrap.tfplan
terraform output -raw state_bucket_name
cd ../..
```

Attendu : un bucket `marketplace-tfstate-<compte>-eu-north-1` (chiffré, versionné, privé, TLS seul).

## 3. Pile principale

```powershell
cd infra/main
$bucket = terraform -chdir=../bootstrap output -raw state_bucket_name
terraform init -backend-config="bucket=$bucket"
terraform validate
terraform plan -var alert_email=<adresse> -var budget_usd=25 -out main.tfplan
```

**Arrêt obligatoire** : montrer le plan à l'équipe et vérifier qu'il ne contient ni NAT gateway, ni load balancer, ni port 22, ni service bloqué. Ensuite seulement :

```powershell
terraform apply main.tfplan
terraform output
cd ../..
```

Notes :
- `-var enable_waf=false` économise environ 1,5 USD, mais retire le contrôle WAF de la démo.
- L'état contient les secrets générés (mots de passe, secret JWT). Ne jamais copier `terraform.tfstate` hors du bucket d'état.
- La création de CloudFront prend 5 à 15 minutes.

## 4. Confirmer l'email SNS

AWS envoie un message « AWS Notification - Subscription Confirmation » à `alert_email` pour le sujet `$NAME-alerts`. Cliquer sur le lien. Sans cela, aucune alarme n'est livrée.

```powershell
aws sns list-subscriptions-by-topic --region $REGION --topic-arn (aws sns list-topics --region $REGION --query "Topics[?contains(TopicArn,'$NAME-alerts')].TopicArn" --output text)
```

Attendu : `SubscriptionArn` différent de `PendingConfirmation`. Les alertes du budget arrivent par un canal distinct (email direct du budget, sans confirmation).

## 5. Clé facultative de l'assistant

Sans clé, l'API reste en `ASSISTANT_MODE=mock`. Pour le mode fournisseur :

```powershell
aws ssm put-parameter --region $REGION --name /marketplace/staging/GEMINI_API_KEY --type SecureString --key-id alias/$NAME-secrets --value "<clé>"
```

Ne jamais coller la clé dans un fichier ni dans l'historique partagé.

## 6. Variables GitHub

Branche `staging` de `Marketplace-DevSecOps/Marketplace-DevSecOps`. Le jeton `gh` n'a pas les droits admin, donc `gh variable set` peut être refusé : demander à un administrateur du dépôt de créer les variables (Settings > Secrets and variables > Actions > Variables), ou, pour `AWS_DEPLOY_ROLE_ARN`, écrire la valeur (non secrète) en constante dans le workflow.

| Variable | Valeur |
| --- | --- |
| `AWS_DEPLOY_ROLE_ARN` | `terraform -chdir=infra/main output -raw deploy_role_arn` |
| `AWS_REGION` | `eu-north-1` |
| `STAGING_INSTANCE_ID` | `terraform -chdir=infra/main output -raw instance_id` |
| `STAGING_URL` | `terraform -chdir=infra/main output -raw cloudfront_url` |

```powershell
gh variable set AWS_DEPLOY_ROLE_ARN --body (terraform -chdir=infra/main output -raw deploy_role_arn)
```

La confiance OIDC n'accepte que `repo:<nameWithOwner>:ref:refs/heads/staging` : les exécutions depuis une autre branche ne touchent jamais AWS.

## 7. Premier déploiement

Le déploiement part d'une poussée sur la branche `staging` (ou `workflow_dispatch` lancé sur `staging`). Ne pas pousser sur `staging` sans l'accord de l'équipe.

```powershell
git switch staging ; git merge --ff-only origin/develop ; git push origin staging
gh run watch
```

Jobs attendus : `build-scan` (build, Trivy, SBOM, Gitleaks), `deploy` (ECR, SSM, smoke test, retour arrière automatique), `dast` (ZAP authentifié). Le premier passage échouera probablement sur un détail : lire les journaux, corriger, relancer. C'est la raison de la marge de deux jours.

Contrôle manuel :

```powershell
$URL = terraform -chdir=infra/main output -raw cloudfront_url
curl.exe -sI "$URL/api/v1/health"      # 200 et en-tête Strict-Transport-Security
```

## 8. Capture des preuves

À lancer après le premier déploiement réussi, puis la veille de la soutenance. Enregistrer les sorties dans `docs/aws/evidence/` (sans identifiant de compte ni secret) ou les garder hors dépôt.

```powershell
aws sts get-caller-identity --query Arn                                               # identité
aws s3 ls s3://$NAME-evidence-$ACCOUNT-$REGION/ --recursive                          # rapports Trivy, ZAP, SBOM par SHA
aws cloudtrail get-trail-status --name $NAME-trail --region $REGION                  # IsLogging = true
aws cloudtrail describe-trails --trail-name-list $NAME-trail --region $REGION --query "trailList[0].LogFileValidationEnabled"
aws configservice describe-compliance-by-config-rule --region $REGION                # conformité continue
aws cloudwatch describe-alarms --alarm-name-prefix $NAME --region $REGION --query "MetricAlarms[].[AlarmName,StateValue]"
aws ssm describe-instance-patch-states --instance-ids (terraform -chdir=infra/main output -raw instance_id) --region $REGION
aws wafv2 list-web-acls --scope CLOUDFRONT --region us-east-1
aws ecr describe-image-scan-findings --repository-name marketplace-backend --image-id imageTag=<sha> --region $REGION
aws kms get-key-rotation-status --key-id alias/$NAME-secrets --region $REGION
```

Le tableau complet « contrôle / commande de preuve » est dans `docs/aws/security-controls-matrix.md` : passer chaque ligne de « configuré » à « exécuté » puis « validé » une fois la sortie archivée.

## 9. Répétition de la démo

Suivre `docs/aws/DEMO-SCRIPT.md` en entier au moins une fois le mardi ou le mercredi, chronomètre en main (10 à 12 minutes). Prévoir la réception de l'email d'alarme (délai de quelques minutes) et vérifier que le quota d'alertes n'est pas déjà en `ALARM` avant la démo.

## 10. Démantèlement

Après la soutenance (jeudi 2026-12-24), suivre `docs/aws/cost-and-teardown.md` :

```powershell
pwsh -File infra/scripts/teardown.ps1 -ExportOnly     # export des preuves, rien n'est détruit
pwsh -File infra/scripts/teardown.ps1                 # export, destroy main, destroy bootstrap, vérifications
pwsh -File infra/scripts/teardown.ps1 -VerifyOnly     # vérifications seules, à relancer le lendemain
```

Puis supprimer les clés d'accès de `Mohamed` et retirer `AdministratorAccess`.

## Dépannage rapide

| Symptôme | Piste |
| --- | --- |
| `AccessDenied` explicite SCP lors du plan ou de l'apply | Service ou région hors liste autorisée : relancer le préflight, ne pas contourner |
| Le bucket d'état existe déjà | Le nom contient l'identifiant de compte ; récupérer l'existant avec `terraform output` dans `infra/bootstrap` |
| Page CloudFront 502/504 | Instance pas encore prête (bootstrap Docker) ou conteneurs arrêtés : `aws ssm start-session --target <instance_id>` puis `docker ps` |
| Job `deploy` : `AccessDenied` sur `sts:AssumeRoleWithWebIdentity` | Le workflow ne tourne pas sur `refs/heads/staging`, ou `AWS_DEPLOY_ROLE_ARN` est faux |
| Aucun email d'alarme | Abonnement SNS non confirmé (étape 4) |
| Job dast échoue avec « DAST validity » (403) | La règle de débit WAF (2000 / 5 min / IP) a bloqué l'IP du runner : avant le scan, `terraform plan -var waf_rate_limit=20000` puis `apply`, relancer le job, puis remettre la valeur par défaut |
| Scan ZAP bloqué par 429 | Vérifier `QUOTA_MULTIPLIER=50` dans le compose de staging |
