# CloudWatch — historique des alarmes marketplace-staging (3 jours)

Export en lecture seule du 2026-12-21 16:12:40 UTC, compte <compte-aws>. Données brutes conservées hors Git (.agents/), seules les synthèses anonymisées sont versionnées.

Commande : `aws cloudwatch describe-alarm-history --history-item-type StateUpdate --start-date 2026-12-18T16:12:40Z --end-date 2026-12-21T16:12:40Z` (eu-north-1). Les alarmes existent depuis le 2026-12-20 vers 17:27 UTC : la fenêtre utile est donc d’environ 47 h.

| Alarme | Métrique | Seuil / période | État à l’export | OK→ALARM | ALARM→OK |
|---|---|---|---|---|---|
| marketplace-staging-app-http-401-invalid-credentials | marketplace/App/http-401-invalid-credentials | 10 / 300 s | OK | 0 | 0 |
| marketplace-staging-app-http-429-rate-limited | marketplace/App/http-429-rate-limited | 20 / 300 s | OK | 0 | 0 |
| marketplace-staging-cis-cloudtrail-config-changes | marketplace/CIS/cloudtrail-config-changes | 1 / 300 s | OK | 0 | 0 |
| marketplace-staging-cis-console-login-failures | marketplace/CIS/console-login-failures | 1 / 300 s | OK | 0 | 0 |
| marketplace-staging-cis-console-login-without-mfa | marketplace/CIS/console-login-without-mfa | 1 / 300 s | OK | 0 | 0 |
| marketplace-staging-cis-iam-policy-changes | marketplace/CIS/iam-policy-changes | 1 / 300 s | OK | 3 | 3 |
| marketplace-staging-cis-kms-key-disable-or-deletion | marketplace/CIS/kms-key-disable-or-deletion | 1 / 300 s | OK | 0 | 0 |
| marketplace-staging-cis-nacl-changes | marketplace/CIS/nacl-changes | 1 / 300 s | OK | 0 | 0 |
| marketplace-staging-cis-root-account-usage | marketplace/CIS/root-account-usage | 1 / 300 s | OK | 0 | 0 |
| marketplace-staging-cis-route-table-changes | marketplace/CIS/route-table-changes | 1 / 300 s | OK | 0 | 0 |
| marketplace-staging-cis-s3-bucket-policy-changes | marketplace/CIS/s3-bucket-policy-changes | 1 / 300 s | OK | 1 | 1 |
| marketplace-staging-cis-security-group-changes | marketplace/CIS/security-group-changes | 1 / 300 s | OK | 0 | 0 |
| marketplace-staging-cis-unauthorized-api-calls | marketplace/CIS/unauthorized-api-calls | 1 / 300 s | OK | 25 | 25 |
| marketplace-staging-ec2-cpu-high | AWS/EC2/CPUUtilization | 80 / 300 s | OK | 0 | 0 |
| marketplace-staging-ec2-status-check-failed | AWS/EC2/StatusCheckFailed | 1 / 60 s | OK | 0 | 0 |

## Transitions détaillées (hors passage initial INSUFFICIENT_DATA→OK)

| Horodatage UTC | Alarme | Transition |
|---|---|---|
| 2026-12-20 17:31:28 | marketplace-staging-cis-iam-policy-changes | OK to ALARM |
| 2026-12-20 17:46:28 | marketplace-staging-cis-iam-policy-changes | ALARM to OK |
| 2026-12-20 17:48:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-20 18:32:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-20 18:35:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-20 19:04:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-20 19:49:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-20 20:04:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-20 20:49:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-20 21:04:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-20 21:50:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-20 22:05:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-20 22:50:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-20 23:05:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-20 23:10:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-20 23:25:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-20 23:49:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-21 00:04:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-21 00:14:52 | marketplace-staging-cis-s3-bucket-policy-changes | OK to ALARM |
| 2026-12-21 00:15:28 | marketplace-staging-cis-iam-policy-changes | OK to ALARM |
| 2026-12-21 00:29:52 | marketplace-staging-cis-s3-bucket-policy-changes | ALARM to OK |
| 2026-12-21 00:30:28 | marketplace-staging-cis-iam-policy-changes | ALARM to OK |
| 2026-12-21 00:50:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-21 01:05:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-21 01:50:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-21 02:12:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-21 02:50:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-21 03:05:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-21 03:18:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-21 03:33:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-21 03:49:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-21 04:04:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-21 04:50:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-21 05:05:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-21 05:49:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-21 06:05:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-21 06:50:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-21 07:06:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-21 07:50:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-21 08:05:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-21 08:49:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-21 09:12:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-21 09:50:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-21 10:05:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-21 10:50:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-21 11:05:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-21 11:49:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-21 12:06:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-21 12:50:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-21 13:05:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-21 13:49:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-21 14:04:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-21 14:18:28 | marketplace-staging-cis-iam-policy-changes | OK to ALARM |
| 2026-12-21 14:33:28 | marketplace-staging-cis-iam-policy-changes | ALARM to OK |
| 2026-12-21 14:49:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-21 15:04:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |
| 2026-12-21 15:49:33 | marketplace-staging-cis-unauthorized-api-calls | OK to ALARM |
| 2026-12-21 16:06:33 | marketplace-staging-cis-unauthorized-api-calls | ALARM to OK |

Une requête Logs Insights complémentaire (appels IAM et S3 de modification de politique réussis, tranches de 5 min) retrouve un événement réel derrière chaque passage en ALARM hors CIS 4.1 : PutRolePolicy à 2026-12-20 17:30, PutRolePolicy et PutBucketPolicy à 2026-12-21 00:10, CreateRole et PutRolePolicy à 2026-12-21 14:15 (cohérent avec la création pré-approuvée du rôle IAM de la revue IA). Ces alarmes ont donc réagi à de vraies modifications. Aucune autre alarme n’a quitté l’état OK. L’alarme CIS 4.1 est analysée dans [la vérification A1](../monitoring/a1-late-check.md).
