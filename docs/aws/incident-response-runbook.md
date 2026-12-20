# Runbook de réponse aux incidents (AWS, staging)

Pratique couverte : Security Incident Management (Tier 2). **Statut honnête : ce runbook est écrit mais n'a jamais été joué sur AWS. Les exercices (« à capturer ») restent à faire après l'`apply`.**

Variables : `$REGION=eu-north-1`, `$NAME=marketplace-staging`, `$ACCOUNT=$(aws sts get-caller-identity --query Account --output text)`.

## 1. Rôles

| Rôle | Responsabilité | Titulaire |
|---|---|---|
| Responsable d'incident | Décide, coordonne, tient la chronologie | Mohamed (propriétaire du compte AWS) |
| Responsable technique | Investigue et applique les correctifs | Membre de l'équipe disponible |
| Communication | Informe l'encadrant et l'équipe | Membre désigné au début de l'incident |

Contact des alertes : l'adresse `alert_email` reçoit les notifications SNS (`$NAME-alerts`). L'abonnement doit avoir été confirmé manuellement, sinon aucune alerte n'arrive.

## 2. Niveaux de gravité

| Niveau | Exemple | Délai de prise en charge visé |
|---|---|---|
| Critique | Clé AWS ou secret publié, usage du compte root, CloudTrail arrêté | Immédiat |
| Élevé | Attaque en cours (WAF, 401 massifs), déploiement défectueux en ligne | 1 heure |
| Moyen | Alarme CPU ou statut EC2, dérive de conformité Config | Même jour |

## 3. Procédure générale

1. **Détecter** : lire l'e-mail SNS, noter l'alarme et l'heure.
2. **Qualifier** : vrai incident ou faux positif, fixer le niveau.
3. **Préserver les preuves** (section 5) avant toute remédiation destructive.
4. **Contenir**, **éradiquer**, **rétablir** : voir le scénario concerné.
5. **Post-mortem** (section 6) sous 48 h.

## 4. Scénarios

### 4.1 Alarme déclenchée

Alarmes existantes : préfixe `$NAME-cis-*` (CloudTrail, 11 filtres de type CIS), `$NAME-app-http-401-invalid-credentials`, `$NAME-app-http-429-rate-limited`, `$NAME-ec2-status-check-failed`, `$NAME-ec2-cpu-high`, plus des règles EventBridge (réseau, KMS, CloudTrail, S3, Config).

```powershell
aws cloudwatch describe-alarms --alarm-name-prefix $NAME --state-value ALARM --region $REGION --query "MetricAlarms[].[AlarmName,StateUpdatedTimestamp]"
aws cloudwatch describe-alarm-history --alarm-name <alarme> --region $REGION --max-items 5
```

| Alarme | Première action |
|---|---|
| `cis-root-account-usage`, `cis-console-login-without-mfa`, `cis-console-login-failures` | Identifier l'acteur dans CloudTrail (4.2 si une clé est en cause). Usage root non prévu : traiter comme critique, changer le mot de passe root. |
| Appels non autorisés, changements IAM, SG, NACL, routes, S3, KMS | Chercher l'événement dans CloudTrail ; annuler le changement s'il n'est pas légitime. |
| Changement de configuration CloudTrail | Critique : vérifier `get-trail-status`, relancer `start-logging`, enquêter sur l'auteur. |
| `http-401-invalid-credentials` (seuil 10) | Voir 4.4 (force brute). |
| `http-429-rate-limited` (seuil 20) | Abus de quotas : identifier l'IP dans les logs, voir 4.4. |
| `ec2-status-check-failed` / `ec2-cpu-high` | Voir les logs applicatifs et `aws ec2 describe-instance-status` ; redéployer ou redémarrer l'instance. |

Recherche dans CloudTrail (90 jours d'historique des événements de gestion, sans coût) :

```powershell
aws cloudtrail lookup-events --region $REGION --lookup-attributes AttributeKey=Username,AttributeValue=<utilisateur> --max-results 50
```

Les alarmes CloudFront et WAF n'envoient pas de notification (SNS bloqué en `us-east-1` par la SCP) : consulter le tableau de bord `$NAME-overview` pendant la démonstration.

### 4.2 Clé d'accès AWS divulguée

Critique. Le compte utilise des clés longues sur le poste de Mohamed (utilisateur IAM `Mohamed`).

1. **Désactiver** immédiatement la clé (ne pas la supprimer encore) :
   ```powershell
   aws iam update-access-key --user-name Mohamed --access-key-id <AKIA...> --status Inactive
   ```
2. **Lister l'activité** de la clé : `aws cloudtrail lookup-events --lookup-attributes AttributeKey=AccessKeyId,AttributeValue=<AKIA...> --region $REGION`.
3. Chercher des ressources créées par l'attaquant (instances, utilisateurs, rôles, clés) et les supprimer après avoir conservé les preuves (section 5).
4. Créer une nouvelle clé, la configurer localement (`aws configure`), supprimer l'ancienne.
5. Si le secret est dans Git : le considérer comme compromis même après suppression de l'historique ; Gitleaks (CI existante) doit avoir signalé la fuite.
6. Révoquer les sessions actives du rôle si besoin : politique de refus `aws:TokenIssueTime` sur l'utilisateur.

Le déploiement CI n'utilise aucune clé (OIDC) : une fuite de clé ne concerne que le poste local.

### 4.3 Rotation du secret JWT (et des mots de passe base de données)

Quand : fuite suspectée, départ d'un membre, exercice. Effet : toutes les sessions existantes sont invalidées (les utilisateurs doivent se reconnecter).

Le secret `JWT_ACCESS_SECRET` est un `random_password` Terraform stocké en SecureString dans `/marketplace/staging/` (clé KMS client). Rotation :

```powershell
cd infra/main
terraform plan -replace="random_password.jwt_access_secret" -out rotate.tfplan   # relire le plan
terraform apply rotate.tfplan
gh workflow run deploy-aws.yml --ref staging    # le déploiement relit le paramètre
```

Pour les mots de passe de base, remplacer `random_password.db_owner` / `random_password.db_app` change aussi le rôle PostgreSQL : le script de déploiement réapplique le mot de passe applicatif, mais le volume existant garde l'ancien mot de passe propriétaire. Pour un environnement de démonstration, préférer la rotation du seul secret JWT ; pour la base, prévoir une fenêtre et vérifier avec le smoke test.

Rappel : l'état Terraform contient ces valeurs ; le bucket d'état est privé, chiffré et versionné.

### 4.4 Attaque par déni de service ou force brute (WAF)

Défenses déjà en place (code, non encore appliquées) : WAF CloudFront avec règles gérées (Common, KnownBadInputs, IpReputation) et règle de limite de débit par IP, quotas applicatifs (429), journaux WAF dans `aws-waf-logs-$NAME` (us-east-1, 14 jours).

1. Mesurer : tableau de bord `$NAME-overview` (requêtes et `BlockedRequests`), puis les IP principales :
   ```powershell
   aws logs start-query --region us-east-1 --log-group-name aws-waf-logs-$NAME --start-time <epoch> --end-time <epoch> --query-string "stats count(*) as n by httpRequest.clientIp, action | sort n desc | limit 20"
   ```
2. Bloquer : abaisser `waf_rate_limit` (variable Terraform) ou ajouter un ensemble d'IP bloquées, puis `terraform plan` et `apply`.
3. Si l'`enable_waf` est à `false` (économie), le réactiver d'abord.
4. Les 401 en rafale peuvent être un bourrage d'identifiants : vérifier dans `/marketplace/staging/app` (JSON pino-http) s'il y a des comptes réels visés, prévenir les utilisateurs concernés.
5. Dernier recours : retirer l'entrée 80 du groupe de sécurité de l'instance (le site devient indisponible, les données restent protégées).

Politique AWS : pas de test de déni de service ni d'inondation, y compris pour nos exercices.

### 4.5 Déploiement défectueux (retour arrière)

Le workflow `deploy-aws.yml` déclenche un retour arrière automatique si le smoke test échoue. Manuellement :

```powershell
aws ssm send-command --region $REGION --document-name $NAME-deploy --parameters ImageTag=rollback --instance-ids <i-...>
aws ssm list-command-invocations --region $REGION --details --max-results 1
```

Limite connue : les migrations Prisma ne reculent jamais. Un retour arrière redéploie l'image précédente sans migration ; les migrations doivent donc rester compatibles avec la version précédente. Le paramètre `ImageTag=status` du même document affiche les tags courant et précédent.

### 4.6 Compromission suspectée de l'instance

1. Préserver les preuves (section 5), notamment un instantané du volume.
2. Isoler : remplacer le groupe de sécurité par un groupe sans entrée ni sortie (la session SSM coupe aussi, utiliser alors les instantanés).
3. Reconstruire : l'instance est jetable. `terraform apply -replace=aws_instance.app` recrée une instance saine depuis l'AMI à jour ; les secrets sont relus depuis SSM.
4. Faire tourner (rotation) tous les secrets lus par l'instance (4.3) et la clé de rôle d'instance se renouvelle seule.

## 5. Préservation des preuves

À faire avant de supprimer ou reconstruire quoi que ce soit :

```powershell
$TS = Get-Date -Format yyyyMMdd-HHmmss
mkdir evidence-$TS
aws cloudwatch describe-alarm-history --region $REGION --start-date <ISO> > evidence-$TS/alarm-history.json
aws logs filter-log-events --region $REGION --log-group-name /marketplace/staging/cloudtrail --start-time <epoch-ms> > evidence-$TS/cloudtrail-cwl.json
aws logs filter-log-events --region $REGION --log-group-name /marketplace/staging/app --start-time <epoch-ms> > evidence-$TS/app.json
aws ec2 create-snapshot --region $REGION --volume-id <vol> --description "incident-$TS" --tag-specifications "ResourceType=snapshot,Tags=[{Key=incident,Value=$TS}]"
aws s3 sync s3://$NAME-evidence-$ACCOUNT-$REGION evidence-$TS/s3-evidence
aws cloudtrail validate-logs --trail-arn <arn> --start-time <ISO> > evidence-$TS/cloudtrail-validation.txt
```

- Les journaux CloudTrail validables sont dans le bucket d'audit (rétention 30 jours, validation d'intégrité activée).
- Calculer une empreinte : `Get-FileHash evidence-$TS\* -Algorithm SHA256 > evidence-$TS/SHA256SUMS.txt`.
- Conserver hors AWS : le compte est détruit après la soutenance (voir le démantèlement).
- Les journaux WAF vivent en `us-east-1` (14 jours) et ceux de l'application en `eu-north-1` (14 jours) : les exporter vite.

## 6. Modèle de post-mortem

```
# Post-mortem : <titre>
Date / heure de détection : 
Date / heure de résolution : 
Gravité : 
Responsable d'incident : 

## Résumé (3 phrases)
## Chronologie (UTC)
| Heure | Événement | Source (alarme, CloudTrail, e-mail) |
## Cause racine
## Impact (données, disponibilité, coût)
## Ce qui a bien fonctionné
## Ce qui a mal fonctionné
## Actions correctives
| Action | Responsable | Échéance | Fait |
## Preuves conservées (chemin, empreinte SHA-256)
```

## 7. Exercices à réaliser et capturer

| Exercice | Résultat attendu | Preuve |
|---|---|---|
| Appel AWS refusé avec un utilisateur sans droit | Alarme `cis-unauthorized-api-calls` puis e-mail SNS | Capture de l'e-mail et `describe-alarm-history` |
| 11 échecs de connexion API | Alarme `http-401-invalid-credentials` | `describe-alarm-history` |
| Sonde SQLi par `curl` sur CloudFront | 403 du WAF, entrée dans `aws-waf-logs-$NAME` | Réponse `curl`, requête Logs Insights |
| Retour arrière manuel | Tag précédent redéployé, smoke test OK | Sortie `ssm list-command-invocations` |

Ces exercices ne sont pas faits : à marquer « exécuté » dans la matrice des contrôles seulement après capture.
