# Surveillance — nouvelle vérification du 21 décembre 2026

CloudTrail transmet les événements à /marketplace/staging/cloudtrail. Le filtre CIS 4.1 alimente la métrique puis l’alarme marketplace-staging-cis-unauthorized-api-calls, reliée au sujet SNS et à son abonnement courriel. L’historique AWS consulté confirme OK → ALARM à 01:50:33 UTC et ALARM → OK à 02:12:33 UTC. Le relevé fourni indique 7 événements pour un seuil de 1. La réception du courriel reste à confirmer.

Requête Logs Insights sur 36 h, fin 2026-12-21 02:17:14 UTC, eu-north-1, statut Complete. [Résultat agrégé](denials.txt), compte et sessions réduits à des alias. Une ligne sans ARN commence directement par le service.

```
fields userIdentity.arn, eventSource, eventName, errorCode, awsRegion
| filter errorCode like /AccessDenied|UnauthorizedOperation/
| stats count(*) as n by userIdentity.arn, eventSource, eventName, errorCode, awsRegion
| sort n desc
```

Avant réglage, 259 refus de marketplace-staging-config/ConfigResourceCompositionSession (Config). Les 12 refus STS AssumeRoleWithWebIdentity correspondent à l’incident de confiance OIDC traité dans 12759b4. Les 22 refus de AccountFullAccessRole (Org) dans us-east-1 impliquent l’administration de l’organisation au-delà de la frontière du projet. Conserver ces événements et les huit autres refus (Other) pour investigation.

Après réglage **simulé**, seuls les 79 AccessDenied de cloudcontrolapi.amazonaws.com ListResources en eu-north-1 de cette session exacte sont écartés de la métrique. Cette découverte est attendue sous SCP. Un abus du même appel dans la session resterait dans les journaux. Les autres opérations restent comptabilisées, même pour Config. Enregistrement Config inchangé. Aucun changement déployé.

`python docs/devsecops/evidence/monitoring/test_filter.py` appelle TestMetricFilter sur neuf événements synthétiques sans ingestion. Résultat observé [2,3,4,5,6,7,8]. Les écarts de session, opération, service, région et code ainsi que l’absence d’ARN restent détectés. Terraform fmt, init sans backend et validate réussis.

Surveillance programmée à 04:17 UTC dans scheduled-security.yml. npm et Trivy bloquent HIGH/CRITICAL, ZAP utilise un spider sans formulaires et une analyse passive hors assistant. Chaque échec actualise le ticket security du type concerné. Exécution planifiée non exécutée avant fusion sur develop.
