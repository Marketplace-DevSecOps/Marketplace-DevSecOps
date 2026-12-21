# AWS Config — conformité par règle (eu-north-1)

Export en lecture seule du 2026-12-21 16:12:40 UTC, compte <compte-aws>. Données brutes conservées hors Git (.agents/), seules les synthèses anonymisées sont versionnées.

Commandes : `aws configservice describe-compliance-by-config-rule`, `describe-config-rule-evaluation-status`, `get-compliance-details-by-config-rule` (une par règle).

| Règle | Conformité | Ressources évaluées | Dernière évaluation réussie |
|---|---|---|---|
| marketplace-staging-cloudtrail-enabled | COMPLIANT | 1 × AWS::::Account COMPLIANT | 2026-12-20 17:27:20 |
| marketplace-staging-ec2-imdsv2-check | COMPLIANT | 1 × AWS::EC2::Instance COMPLIANT | 2026-12-20 17:27:10 |
| marketplace-staging-encrypted-volumes | COMPLIANT | 1 × AWS::EC2::Volume COMPLIANT | 2026-12-20 17:27:08 |
| marketplace-staging-iam-user-mfa-enabled | INSUFFICIENT_DATA | aucune | 2026-12-20 17:28:51 |
| marketplace-staging-restricted-ssh | COMPLIANT | 3 × AWS::EC2::SecurityGroup COMPLIANT | 2026-12-20 17:27:05 |
| marketplace-staging-root-account-mfa-enabled | INSUFFICIENT_DATA | aucune | 2026-12-20 17:27:21 |
| marketplace-staging-s3-public-read-prohibited | COMPLIANT | 4 × AWS::S3::Bucket COMPLIANT | 2026-12-21 00:14:11 |
| marketplace-staging-s3-ssl-requests-only | COMPLIANT | 4 × AWS::S3::Bucket COMPLIANT | 2026-12-21 00:14:11 |

## Ressources non conformes

Aucune ressource NON_COMPLIANT à la date de l’export : rien à détailler.

## Règles en INSUFFICIENT_DATA

`marketplace-staging-iam-user-mfa-enabled` et `marketplace-staging-root-account-mfa-enabled` sont des règles périodiques au niveau du compte. Leur évaluation s’exécute sans erreur (aucun `LastErrorCode`), mais `get-compliance-details-by-config-rule` ne renvoie aucun résultat : aucune ressource évaluée n’a été rattachée. Interprétation : pour la règle IAM, aucun utilisateur IAM n’est dans le périmètre enregistré ; pour la règle root, le résultat dépend de l’enregistrement de la ressource `AWS::::Account`. Ce n’est ni une conformité ni une non-conformité. Vérification manuelle de la MFA root et des utilisateurs IAM : voir [human-actions](../../human-actions.md).
