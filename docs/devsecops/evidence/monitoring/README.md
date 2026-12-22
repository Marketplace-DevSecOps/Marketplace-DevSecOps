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

## Complément de phase A du 21/12/2026

Le [plan détaillé](plan-phase-a.md) bloque toute application. Dernière lecture de describe-alarm-history, eu-north-1, sans ingestion de test. Le 21/12, OK → ALARM à 02:50:33 UTC puis ALARM → OK à 03:05:33 UTC. Il s’agit du filtre initial. Aucune conclusion sur le comportement après application.

Une seule tentative de gh workflow run scheduled-security.yml --ref feature/tier1-completion. GitHub répond HTTP 404, workflow absent de develop. Dispatch, second passage en ligne et cron non exécutés.

Validation complémentaire hors ligne avec Bash, jq 1.8.2 et le bloc run de l’étape de signalement extrait du workflow. Commande gh simulée sans accès réseau, une première page d’issues sans rapport puis une deuxième page initialement vide. Pour chaque catégorie, le premier passage crée une fiche simulée. Le deuxième retrouve la fiche sur la seconde page, même fermée, et émet PATCH sur son numéro. Traces observées sur deux numéros de run distincts :

    npm: create,update
    trivy: create,update
    zap: create,update

Ce test ne valide ni les autorisations du jeton Actions ni les réponses réelles de GitHub. Reprendre #42 après fusion.

## Application du filtre du 21/12/2026

Le filtre de efc8145 a été appliqué seul par plan ciblé (0 création, 1 modification, 0 destruction, attribut `pattern` uniquement), terminé à 13:40:17 UTC. Motif en ligne identique à l’état Terraform et TestMetricFilter conforme. Détails dans [apply-a1.md](apply-a1.md).

Vérification différée (2,5 h après application) : l’alarme passe toujours en ALARM une fois par heure, car la découverte Config produit d’autres refus SCP que ListResources. Fenêtre trop courte pour mesurer un taux, cycle horaire persistant constaté. Détails dans [a1-late-check.md](a1-late-check.md).

## Décision du 21/12/2026 sur l’alarme CIS 4.1 : option (a), garder et documenter

Le propriétaire du projet a choisi l’option (a) du [constat 1](../../human-actions.md) : l’alarme `marketplace-staging-cis-unauthorized-api-calls` reste stricte. Le filtre reste celui appliqué à 13:40 UTC, avec la seule exclusion vérifiée (cloudcontrolapi `ListResources` de la session Config en eu-north-1). Aucune modification Terraform ni AWS.

### Justification

- Option (b) écartée : exclure tous les AccessDenied de la session Config masquerait un vrai appel non autorisé fait avec ce rôle ou une session usurpée. C’est précisément ce que CIS 4.1 doit détecter.
- Option (c) écartée : restreindre l’enregistreur AWS Config aux types de ressources du projet réduirait la couverture de conformité (les huit règles Config et l’inventaire du compte).
- Coût de l’option (a) : une alarme environ horaire, connue et expliquée. Elle se trie en quelques minutes.

### Bruit mesuré après application (lecture seule du 22/12/2026)

`aws cloudwatch describe-alarm-history --alarm-name marketplace-staging-cis-unauthorized-api-calls --history-item-type StateUpdate --start-date 2026-12-21T13:40:17Z` (eu-north-1) : 13 passages OK → ALARM entre 13:40 UTC le 21/12 et 00:50 UTC le 22/12 (13:49 puis chaque heure vers hh:48–hh:51, plus 20:10 et 20:30). Requête Logs Insights sur `/marketplace/staging/cloudtrail`, fenêtre 13:40:17–00:40 UTC, refus restant comptés après l’exclusion : 82 refus au total.

| Origine (alias) | Refus | Exemples | Lecture |
|---|---:|---|---|
| rôle `marketplace-staging-config`, session `ConfigResourceCompositionSession` | 58 | appmesh, guardduty, medialive, transfer, dms… (List*/Describe*) | Bruit connu : découverte Config refusée par la SCP |
| rôle `marketplace-staging-config`, session `AWSConfig-Describe` | 5 | redshift `DescribeClusters`, `DescribeClusterSnapshots`… | Bruit connu, même cause |
| rôle d’organisation `AccountFullAccessRole` (session humaine, alias `<session>`) | 19 | pricingplanmanager `ListSubscriptions`, shield `GetSubscriptionState`, iam `ListAccountAliases`, controlcatalog `ListControls` | Consultation de la console par un membre, us-east-1 et eu-north-1 : à confirmer avec la personne à chaque fois |

Ces 19 refus d’une session humaine montrent pourquoi l’alarme reste stricte : une exclusion plus large les aurait mélangés au bruit Config.

### Triage par l’intervenant

1. À la réception du courriel SNS, ouvrir CloudWatch Logs Insights, groupe `/marketplace/staging/cloudtrail`, région eu-north-1, sur les 15 minutes avant l’alarme :

   ```text
   filter errorCode like /AccessDenied|UnauthorizedOperation/
   | filter !(eventSource = "cloudcontrolapi.amazonaws.com" and eventName = "ListResources" and userIdentity.arn like /ConfigResourceCompositionSession/)
   | stats count(*) as n by userIdentity.arn, eventSource, eventName, errorCode, awsRegion
   | sort n desc
   ```

   Une variante PowerShell (fenêtre de 36 h, ARN anonymisés) est conservée hors dépôt dans `.agents/tasks/denied-calls.ps1`.
2. Si toutes les lignes viennent du rôle `marketplace-staging-config` (sessions `ConfigResourceCompositionSession` ou `AWSConfig-Describe`) avec des opérations List*, Describe* ou Get* : bruit connu, clôturer sans action.
3. Sinon, traiter comme un incident : identifier la personne ou le rôle, la source IP et l’agent dans l’événement CloudTrail complet, confirmer avec la personne concernée, et ouvrir un ticket `security` si l’appel n’est pas expliqué.
4. Revoir cette décision si le volume du bruit change nettement, ou avant tout passage en production.

## Surveillance quotidienne exécutée sur develop (22/12/2026)

`gh run list --workflow scheduled-security.yml --limit 5 --json event,conclusion,createdAt,url,headBranch` le 22/12/2026 à 00:44 UTC : aucune exécution `schedule` à ce moment, seulement les deux dispatchs en échec du 21/12 (avant le correctif 796301c). Le cron `17 4 * * *` n’avait pas encore eu lieu depuis la fusion. Un dispatch manuel a donc été lancé sur develop (`gh workflow run scheduled-security.yml --ref develop`) : [run 50937972870](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50937972870), événement `workflow_dispatch`, SHA 543c98a, **succès** des trois jobs npm, trivy et zap. Ce run est un **déclenchement manuel**, pas une exécution planifiée. La première exécution planifiée est attendue le 22/12/2026 à 04:17 UTC (relever avec `gh run list -w scheduled-security.yml -e schedule`). Le ticket #46 (échecs ZAP du 21/12) reste ouvert : sa clôture sur preuve de ce run est laissée à Mohamed.

## Chaîne de preuve de la pratique

1. Détection réelle : alarme `marketplace-staging-ec2-cpu-high` OK → ALARM le 21/12/2026 à 17:51:54 UTC, retour OK à 18:06:54, nouvelle ALARM à 18:31:54 et retour OK à 18:36:54 (historique CloudWatch relu le 22/12/2026).
2. Analyse et correction : [rapport d’incident](incident-2026-12-21-patch-scan.md), corrigé par la [PR #64](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/64), approuvée par anasIRISI à 19:19:21 UTC et fusionnée dans develop à 19:41:39 UTC.
3. Alarme CIS 4.1 stricte avec décision documentée (ci-dessus).
4. Contrôles quotidiens réussis sur develop (run 50937972870, dispatch manuel).
