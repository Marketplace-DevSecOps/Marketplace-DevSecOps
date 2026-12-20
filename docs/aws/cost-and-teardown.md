# Coûts et démantèlement

Les montants sont des **estimations** pour 5 jours (environ 120 heures, du lundi au vendredi) en `eu-north-1`, calculées à partir des tarifs publics habituels d'AWS. Elles n'ont pas été mesurées : le déploiement n'a pas eu lieu. Vérifier les tarifs sur la page de chaque service avant d'appliquer. Les crédits (environ 100 USD) couvrent largement ce total, mais la facture réelle doit être contrôlée (section 2).

## 1. Estimation par service (5 jours)

| Service | Hypothèse | Estimation (USD) |
| --- | --- | --- |
| EC2 `t3.micro` | 120 h à environ 0,0114 USD/h | 1,4 |
| EBS gp3 20 Go chiffré | Facturé au prorata du mois | 0,3 |
| Adresse IPv4 publique | 120 h à 0,005 USD/h | 0,6 |
| VPC, sous-réseau, groupe de sécurité | Gratuit (pas de NAT, pas de load balancer) | 0 |
| CloudFront | Offre gratuite (1 To et 10 M requêtes par mois) | 0 |
| WAFv2 (us-east-1) | ACL 5 USD/mois, 4 règles à 1 USD/mois, prorata 5 jours, requêtes à 0,60 USD/M | 1,5 |
| CloudTrail | Premier trail d'événements de gestion gratuit ; stockage S3 négligeable | 0 |
| AWS Config | Environ 0,003 USD par élément enregistré, 8 règles à environ 0,001 USD par évaluation (premières règles au tarif de base) | 1 à 3 |
| CloudWatch Logs | Ingestion à environ 0,50 USD/Go, volume attendu de quelques centaines de Mo (applicatif, VPC flow, CloudTrail, WAF) | 0,5 à 1,5 |
| CloudWatch alarmes | Environ 0,10 USD par alarme et par mois, environ 25 alarmes (facturées sans prorata prudent) | 2,5 |
| CloudWatch dashboard | 3 USD/mois au-delà des 3 premiers gratuits ; 1 tableau de bord ici | 0 (3 en pire cas) |
| KMS clé gérée | 1 USD/mois au prorata + requêtes | 0,2 |
| SSM Parameter Store (standard), Patch Manager, Session Manager | Gratuit | 0 |
| ECR | Quelques centaines de Mo à 0,10 USD/Go-mois | 0,1 |
| S3 (état, audit, preuves) | Quelques centaines de Mo | 0,1 |
| SNS email, EventBridge | Dans l'offre gratuite | 0 |
| AWS Budgets | Deux premiers budgets gratuits | 0 |
| **Total estimé** | | **environ 8 à 12, au plus 15** |

Sources de dépassement possibles : instance oubliée après la soutenance (environ 0,27 USD/jour pour l'EC2 et l'IPv4), WAF laissé actif (environ 0,3 USD/jour), alarmes et logs si l'instance reçoit un trafic anormal, scan ZAP actif très long (volume de requêtes WAF et de logs). Le budget `budget_usd` (25 par défaut) envoie des emails à 50, 80 et 100 %.

## 2. Lire les coûts

- **Budgets** : `aws budgets describe-budgets --account-id $ACCOUNT` (valeur dépensée et prévue), ou console Billing > Budgets.
- **Cost Explorer** (activation jusqu'à 24 h après la première utilisation) : filtrer par service, regrouper par jour. En CLI :

```powershell
aws ce get-cost-and-usage --time-period Start=2026-12-20,End=2026-12-26 --granularity DAILY --metrics UnblendedCost --group-by Type=DIMENSION,Key=SERVICE --region us-east-1
```

Les données de facturation ont jusqu'à 24 heures de retard : un chiffre à 0 le lundi soir ne prouve rien. Contrôler chaque matin, et le lendemain du démantèlement.

- **Crédits** : console Billing > Credits. Les crédits s'appliquent automatiquement ; la ligne « Credits » apparaît en négatif dans la facture.

## 3. Démantèlement

À faire dès la fin de la soutenance. Script : `infra/scripts/teardown.ps1`. Il est destructif et demande de taper `DESTROY` (sauf `-AutoApprove`).

Ordre d'exécution :

1. **Export des preuves** (échec = arrêt avant toute destruction) : synchronisation locale du bucket de preuves (`<sha>/` : Trivy, ZAP, SBOM, Gitleaks) et du bucket d'audit (journaux CloudTrail, fichiers *digest* de validation, livraisons Config), sorties `terraform output`, instantanés des alarmes, de la conformité Config, de l'état du trail, de l'état de patch et du tableau de bord. Dossier par défaut : `teardown-evidence/` (à ne pas committer ; le dossier peut contenir des identifiants de compte).
2. **Destroy de `infra/main`** : `force_destroy_buckets=true` n'est appliqué qu'à ce moment, après l'export, puis `terraform destroy`. La suppression de CloudFront prend jusqu'à 15 minutes (désactivation puis suppression).
3. **Destroy de `infra/bootstrap`** : bucket d'état, avec `force_destroy=true` pour supprimer toutes les versions.
4. **Vérifications** (lecture seule, relançables avec `-VerifyOnly`).

```powershell
pwsh -File infra/scripts/teardown.ps1 -ExportOnly   # 1 seulement
pwsh -File infra/scripts/teardown.ps1               # 1 à 4
pwsh -File infra/scripts/teardown.ps1 -VerifyOnly   # 4 seulement
```

Si le destroy échoue en cours de route (délai CloudFront, dépendance), relancer le script : `terraform destroy` est idempotent.

## 4. Vérifications que rien ne facture encore

Le script les exécute toutes. Équivalent manuel (chaque commande doit renvoyer une liste vide) :

```powershell
$REGION='eu-north-1'
aws ec2 describe-instances --region $REGION --filters Name=instance-state-name,Values=pending,running,stopping,stopped --query "Reservations[].Instances[].InstanceId"
aws ec2 describe-volumes --region $REGION --query "Volumes[].VolumeId"
aws ec2 describe-addresses --region $REGION --query "Addresses[].AllocationId"
aws ec2 describe-nat-gateways --region $REGION --filter Name=state,Values=available,pending
aws cloudfront list-distributions --query "DistributionList.Items[].Id"
aws wafv2 list-web-acls --scope CLOUDFRONT --region us-east-1 --query "WebACLs[].Name"
aws ecr describe-repositories --region $REGION --query "repositories[].repositoryName"
aws s3api list-buckets --query "Buckets[?starts_with(Name,'marketplace-')].Name"
aws logs describe-log-groups --region $REGION --log-group-name-prefix /marketplace --query "logGroups[].logGroupName"
aws logs describe-log-groups --region us-east-1 --log-group-name-prefix aws-waf-logs --query "logGroups[].logGroupName"
aws configservice describe-configuration-recorders --region $REGION
aws cloudtrail describe-trails --region $REGION --query "trailList[].Name"
aws cloudwatch describe-alarms --region $REGION --query "MetricAlarms[].AlarmName"
aws sns list-topics --region $REGION
aws budgets describe-budgets --account-id $ACCOUNT
aws iam list-open-id-connect-providers
```

Cas particulier de la clé KMS : une clé gérée ne se supprime pas immédiatement. Terraform planifie la suppression avec un délai de 7 jours (minimum AWS ; la plage autorisée est de 7 à 30 jours). La clé apparaît en `PendingDeletion`, ne coûte plus rien en pratique et disparaît seule. Vérification : `aws kms describe-key --key-id <id> --region $REGION --query KeyMetadata.KeyState`.

Les alarmes de facturation sont différées : refaire un contrôle Cost Explorer le lendemain du démantèlement et le surlendemain. Le coût journalier doit retomber à environ 0.

## 5. Nettoyage de l'identité

Ces actions ne sont pas scriptées volontairement (elles retirent l'accès de l'opérateur) :

```powershell
aws iam list-access-keys --user-name Mohamed
aws iam delete-access-key --user-name Mohamed --access-key-id <AKIA...>
aws iam list-attached-user-policies --user-name Mohamed
aws iam detach-user-policy --user-name Mohamed --policy-arn arn:aws:iam::aws:policy/AdministratorAccess
```

Puis supprimer les clés locales (`aws configure`, fichier `~/.aws/credentials`). Pour fermer complètement le compte d'essai : Billing > Account > Close account (hors périmètre Terraform).

## 6. Après le démantèlement

- Supprimer le dossier `teardown-evidence/` local une fois les preuves copiées vers le support de rendu (ou l'archiver hors dépôt).
- Les variables GitHub (`AWS_DEPLOY_ROLE_ARN`, etc.) deviennent invalides : les supprimer ou laisser le workflow échouer à l'assume-role, ce qui est le comportement attendu.
- Aucune ressource AWS ne subsiste hors celles listées ci-dessus : le code ne crée rien d'autre.
