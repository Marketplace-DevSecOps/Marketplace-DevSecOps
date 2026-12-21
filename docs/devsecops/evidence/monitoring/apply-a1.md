# Application ciblée du filtre CIS 4.1 — 21 décembre 2026

Application pré-approuvée par le propriétaire, limitée à `aws_cloudwatch_log_metric_filter.cis["unauthorized-api-calls"]`. Code identique à develop (ca61de0, contient efc8145). Exécution depuis infra/main avec l’état distant S3, région eu-north-1, `-var=alert_email=<email>`, `-target` sur cette seule adresse. Sorties brutes conservées hors Git.

## Plan

```
# aws_cloudwatch_log_metric_filter.cis["unauthorized-api-calls"] will be updated in-place
  ~ pattern = "{ ($.errorCode = \"*UnauthorizedOperation\") || ($.errorCode = \"AccessDenied*\") }" -> "{ (($.errorCode = \"*UnauthorizedOperation\") || ($.errorCode = \"AccessDenied*\")) && (($.userIdentity.arn NOT EXISTS) || ($.userIdentity.arn != \"arn:aws:sts::<compte-aws>:assumed-role/marketplace-staging-config/ConfigResourceCompositionSession\") || ($.eventSource NOT EXISTS) || ($.eventSource != \"cloudcontrolapi.amazonaws.com\") || ($.eventName NOT EXISTS) || ($.eventName != \"ListResources\") || ($.awsRegion NOT EXISTS) || ($.awsRegion != \"eu-north-1\") || ($.errorCode != \"AccessDenied\")) }"
    # (3 unchanged attributes hidden)
    # (1 unchanged block hidden)
Plan: 0 to add, 1 to change, 0 to destroy.
```

Critère d’application respecté : 0 création, 1 modification, 0 destruction, seul l’attribut `pattern` change.

## Application

```
aws_cloudwatch_log_metric_filter.cis["unauthorized-api-calls"]: Modifications complete after 1s
Apply complete! Resources: 0 added, 1 changed, 0 destroyed.
```

Fenêtre d’exécution : début 2026-12-21T13:40:03Z, fin 2026-12-21T13:40:17Z (UTC). Les autres écarts relevés dans le [plan de phase A](plan-phase-a.md) (CloudFront, `aws_iam_role_policy.deploy`, `aws_s3_bucket_policy.media`) n’ont pas été appliqués.

## Vérification après application

`aws logs describe-metric-filters` sur /marketplace/staging/cloudtrail : le motif en ligne est strictement identique (`-ceq`) à la valeur `pattern` de l’état Terraform (`terraform show -json`). Résultat : `live_equals_tf=True`.

`aws logs test-metric-filter` avec le motif en ligne, un événement CloudTrail synthétique par appel, sans ingestion :

| Événement synthétique | Attendu | Observé |
|---|---|---|
| Session Config ConfigResourceCompositionSession, cloudcontrolapi.amazonaws.com ListResources, eu-north-1, AccessDenied | aucune correspondance | aucune correspondance |
| OIDC GitHub (WebIdentityUser, sans ARN), sts.amazonaws.com AssumeRoleWithWebIdentity, AccessDenied | correspondance | correspondance |
| Rôle EC2, s3.amazonaws.com GetObject, AccessDenied | correspondance | correspondance |
| Session Config, cloudcontrolapi GetResource, AccessDenied | correspondance | correspondance |
| Session Config, cloudcontrolapi ListResources, us-east-1, AccessDenied | correspondance | correspondance |
| Utilisateur IAM, ec2 RunInstances, Client.UnauthorizedOperation | correspondance | correspondance |
| Appel réussi sans errorCode | aucune correspondance | aucune correspondance |

Seule la découverte Config attendue sous SCP est exclue. Les refus OIDC et tous les autres refus restent comptabilisés. L’effet sur l’historique de l’alarme marketplace-staging-cis-unauthorized-api-calls après 13:40:17 UTC n’est pas encore observé : non exécuté à ce stade, comparaison prévue dans une étape ultérieure.
