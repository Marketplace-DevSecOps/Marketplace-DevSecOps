# Script de démonstration (jeudi 2026-12-24, 10 à 12 minutes)

Chaque étape donne la commande ou l'URL, la sortie attendue et la pratique DevSecOps montrée. Les sorties attendues décrivent ce que le code configure : **elles sont à confirmer pendant la répétition** (RUNBOOK, section 9). Si une étape échoue en direct, montrer la capture archivée de la répétition.

Préparation (avant le public) :

```powershell
$REGION='eu-north-1'; $NAME='marketplace-staging'
$ACCOUNT = aws sts get-caller-identity --query Account --output text
$URL = terraform -chdir=infra/main output -raw cloudfront_url
```

Onglets ouverts : GitHub Actions (dernier run `deploy-aws` sur `staging`), console CloudWatch (tableau de bord `marketplace-staging-overview`), console AWS Config, boîte mail des alertes.

| # | Min | Étape | Pratique |
| --- | --- | --- | --- |
| 1 | 0:00 | Contexte et architecture | Threat modeling |
| 2 | 1:30 | OIDC sans clé stockée | IAM, Secrets Management, CD |
| 3 | 3:00 | Déploiement bloqué par Trivy | Shift left, Vulnerability Scanning |
| 4 | 4:30 | ZAP authentifié, constat corrigé | DAST, Penetration Testing |
| 5 | 6:30 | WAF bloque SQLi/XSS | Environment Hardening |
| 6 | 7:30 | Alarme CloudTrail et email | Continuous Monitoring, Security Auditing |
| 7 | 9:00 | Conformité AWS Config | Continuous Compliance |
| 8 | 10:00 | Retour arrière | CD, Incident Management |
| 9 | 11:00 | Démantèlement | Maîtrise des coûts |

## 1. Contexte (1 min 30)

Ouvrir `docs/aws/architecture.md` (diagramme Mermaid) : CloudFront + WAF devant une instance EC2 sans port 22, accessible seulement depuis CloudFront. Citer la limite : GuardDuty, Security Hub, Inspector et Access Analyzer sont bloqués par la SCP de l'organisation ; remplacés par des filtres de métriques CloudTrail, des alarmes et des règles Config. Montrer `docs/aws/threat-model-cloud.md` (STRIDE).

## 2. OIDC : aucune clé AWS dans GitHub (1 min 30)

Dans GitHub : Settings > Secrets and variables > Actions : aucun secret AWS, seulement des variables non secrètes. Ouvrir `.github/workflows/deploy-aws.yml`, étape `configure-aws-credentials` avec `role-to-assume`. Puis la condition de confiance :

```powershell
aws iam get-role --role-name marketplace-deploy --query "Role.AssumeRolePolicyDocument.Statement[0].Condition"
```

Attendu : `aud = sts.amazonaws.com` et `sub = repo:Marketplace-DevSecOps/Marketplace-DevSecOps:ref:refs/heads/staging`. Dire : une autre branche ne peut pas assumer le rôle ; et le rôle ne peut exécuter qu'un seul document SSM sur une seule instance.

## 3. Déploiement bloqué par une vulnérabilité plantée (1 min 30)

Sur une **branche jetable** (jamais fusionnée, jamais sur `staging`), ajouter une dépendance vulnérable connue :

```powershell
git switch -c demo/trivy-high
cd backend ; npm install lodash@4.17.15 --save ; cd ..
git add backend/package.json backend/package-lock.json
git commit -m "demo: planted vulnerable dependency (do not merge)"
git push origin demo/trivy-high
gh workflow run deploy-aws.yml --ref demo/trivy-high
gh run watch
```

Attendu : le job `build-scan` échoue à l'étape Trivy (sévérité HIGH ou CRITICAL), le rapport est en artefact, aucun job AWS ne s'exécute. Revenir ensuite :

```powershell
git switch develop ; git push origin --delete demo/trivy-high ; git branch -D demo/trivy-high
```

Préparer ce run pendant la répétition et le montrer terminé si le temps manque. Vérifier à la répétition que la version choisie déclenche bien une alerte HIGH, sinon choisir une autre version.

## 4. ZAP authentifié, constat, correction (2 min)

Ouvrir le dernier run `deploy-aws`, job `dast` : l'utilisateur de test est créé par `/auth/register` (identifiants fictifs, masqués), ZAP importe `backend/src/contracts/openapi.yaml`, puis scan actif limité à l'URL de staging. Télécharger l'artefact de rapport ou :

```powershell
aws s3 ls s3://$NAME-evidence-$ACCOUNT-$REGION/ --recursive --region $REGION | Select-String zap
```

Montrer un constat (même de niveau moyen ou bas) du rapport, le correctif dans le dépôt (commit lié), puis le rapport du second run où le constat a disparu ou est justifié dans la liste d'exceptions (`.github/zap/allowlist.json`). **À préparer à la répétition** : choisir un constat réel du premier scan ; ne rien inventer. S'il n'y a aucun constat, le dire et montrer le seuil bloquant HIGH. Rappel de la politique AWS de test d'intrusion : CloudFront et EC2 de notre propre compte sont autorisés sans approbation, sans déni de service ni inondation ; ZAP est configuré sans flood.

## 5. WAF bloque une injection SQL et un XSS basiques (1 min)

```powershell
curl.exe -s -o NUL -w "%{http_code}`n" "$URL/api/v1/products?q=1' OR '1'='1"
curl.exe -s -o NUL -w "%{http_code}`n" "$URL/api/v1/products?q=<script>alert(1)</script>"
curl.exe -s -o NUL -w "%{http_code}`n" "$URL/api/v1/health"
```

Attendu : 403 pour les deux premières, 200 pour la troisième. Si le WAF laisse passer l'une des sondes, le dire et montrer les règles actives (la règle commune AWS ne couvre pas tout) plutôt que de forcer le résultat. Preuve côté WAF :

```powershell
aws logs filter-log-events --region us-east-1 --log-group-name aws-waf-logs-$NAME --filter-pattern '{ $.action = "BLOCK" }' --max-items 3
```

Ne pas lancer de volume : pas de boucle, pas d'outil de charge.

## 6. Alarme CloudTrail et email (1 min 30)

Provoquer un appel non autorisé inoffensif : un service bloqué par la SCP, dans la région du trail (la SCP renvoie `AccessDenied`).

```powershell
1..3 | ForEach-Object { aws guardduty list-detectors --region $REGION 2>$null }
aws cloudwatch describe-alarms --alarm-name-prefix $NAME-cis --region $REGION --query "MetricAlarms[?StateValue=='ALARM'].AlarmName"
```

Attendu : l'alarme `unauthorized-api-calls` passe en `ALARM` (de 1 à 5 minutes plus tard) et l'email SNS arrive. Alternative sans CLI : trois échecs de connexion console avec un mauvais mot de passe pour l'utilisateur IAM de démonstration (alarme `console-login-failures`). **Ne jamais utiliser le compte root** pour la démonstration. Lancer la commande dès le début de la démo (étape 1) pour que l'email arrive à temps ; la dernière alarme se réarme toute seule.

## 7. Conformité continue (1 min)

```powershell
aws configservice describe-compliance-by-config-rule --region $REGION --query "ComplianceByConfigRules[].[ConfigRuleName,Compliance.ComplianceType]" --output table
```

Attendu : liste de règles (MFA root, MFA utilisateurs, S3 public, SSL S3, IMDSv2, volumes chiffrés, CloudTrail). **Dire honnêtement** que les règles `root-account-mfa-enabled` et `iam-user-mfa-enabled` sont `NON_COMPLIANT` tant que les MFA ne sont pas activés (RUNBOOK, étape 0). Montrer le tableau de bord CloudWatch et l'état de patch :

```powershell
aws ssm describe-instance-patch-states --instance-ids (terraform -chdir=infra/main output -raw instance_id) --region $REGION
```

## 8. Retour arrière (1 min)

Montrer dans le dernier run (ou dans un run de répétition qui a échoué volontairement) l'étape de smoke test en échec et l'étape de rollback : le fichier `rollback-output.txt` dans l'artefact. Les tags courant et précédent sont conservés sur l'instance par `deploy.sh` ; les afficher via le document SSM (paramètre `ImageTag=status`, exécuté par le script `.github/scripts/ssm-deploy.sh status`) ou dans `previous-deploy.txt` de l'artefact. Rappeler que les migrations ne sont qu'en avant. Provoquer un échec seulement à la répétition, jamais en direct.

## 9. Démantèlement (1 min)

Montrer `infra/scripts/teardown.ps1` et `docs/aws/cost-and-teardown.md` : export des preuves, destroy, vérifications. Afficher le budget :

```powershell
aws budgets describe-budgets --account-id $ACCOUNT --query "Budgets[].[BudgetName,CalculatedSpend.ActualSpend.Amount]" --output table
```

Ne pas exécuter le teardown pendant la présentation, sauf accord de l'équipe (il détruit tout ce qui sert à la démonstration). Exécution prévue juste après.

## Plan de repli

| Incident | Réponse |
| --- | --- |
| CloudFront ne répond pas | Montrer les captures de la répétition et `terraform output` |
| Email d'alarme en retard | Montrer `describe-alarms` et l'historique `describe-alarm-history` |
| Run GitHub Actions bloqué | Ouvrir le run archivé de la répétition |
| Réseau de la salle instable | Dérouler les captures et les fichiers de `docs/aws/evidence/` |

Rappel : ne jamais afficher de clé, de mot de passe ni d'identifiant de compte complet à l'écran (masquer, ou utiliser `************` comme le préflight).
