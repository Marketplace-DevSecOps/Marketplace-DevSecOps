# CloudTrail — refus d’API avant et après le filtre CIS 4.1

Export en lecture seule du 2026-12-21 16:12:40 UTC, compte <compte-aws>. Données brutes conservées hors Git (.agents/), seules les synthèses anonymisées sont versionnées.

Groupe /marketplace/staging/cloudtrail, eu-north-1. Application du filtre : 2026-12-21T13:40:03Z → 2026-12-21T13:40:17Z. Requêtes Logs Insights en lecture seule (statut Complete pour les quatre).

```
fields userIdentity.arn, eventSource, eventName, errorCode, awsRegion | filter errorCode like /AccessDenied|UnauthorizedOperation/ | stats count(*) as n by userIdentity.arn, eventSource, eventName, errorCode, awsRegion | sort n desc | limit 100
```

| Fenêtre | Durée | Refus totaux | Écartés par le nouveau motif | Comptés par le nouveau motif | Événements scannés |
|---|---|---|---|---|---|
| Avant : 2026-12-20T01:40:03Z → 2026-12-21T13:40:03Z | 36 h | 383 | 106 | 277 | 10865 |
| Après : 2026-12-21T13:40:17Z → 2026-12-21T16:12:40Z | 2.5 h | 21 | 6 | 15 | 1099 |

« Refus totaux » est le recordsMatched de Logs Insights. La requête « avant » renvoie les 100 premières combinaisons (somme 377) ; les 6 événements restants sont des combinaisons à une occurrence non listées.

Les journaux CloudTrail ne remontent qu’au 2026-12-20 vers 17:00 UTC (création de la piste) : la fenêtre « avant » couvre en pratique environ 21 h, dont le pic de mise en place de 17 h (144 refus conservés par le nouveau motif sur cette seule heure).

## Répartition par identité (alias)

Alias : Config = session marketplace-staging-config/ConfigResourceCompositionSession ; Config-Describe = autre session du rôle Config ; Org = rôle AccountFullAccessRole de l’organisation ; ResourceExplorer = rôle lié au service Resource Explorer ; sans ARN = fédération OIDC GitHub.

| Identité | Avant (36 h) | Après (2.5 h) |
|---|---|---|
| Config | 333 | 21 |
| sans ARN (OIDC) | 12 | 0 |
| Org | 22 | 0 |
| ResourceExplorer | 6 | 0 |
| Config-Describe | 4 | 0 |

## Refus conservés par le nouveau motif, par heure (simulation Logs Insights sur 3 jours) et métrique réelle

La colonne « métrique » est la somme horaire de marketplace/CIS unauthorized-api-calls (get-metric-statistics, période 3600 s, tranches commençant à hh:12). Avant 13:40 UTC elle inclut encore les ListResources écartés depuis ; après, elle doit égaler la simulation.

| Heure UTC | Refus conservés (simulation, tranche hh:00) | Métrique réelle (tranche hh:12) |
|---|---|---|
| 2026-12-20 17:00 | 144 | 218 |
| 2026-12-20 18:00 | 29 | 18 |
| 2026-12-20 19:00 | 5 | 8 |
| 2026-12-20 20:00 | 4 | 7 |
| 2026-12-20 21:00 | 6 | 8 |
| 2026-12-20 22:00 | 9 | 11 |
| 2026-12-20 23:00 | 6 | 6 |
| 2026-12-21 00:00 | 12 | 16 |
| 2026-12-21 01:00 | 7 | 9 |
| 2026-12-21 02:00 | 5 | 7 |
| 2026-12-21 03:00 | 4 | 5 |
| 2026-12-21 04:00 | 7 | 10 |
| 2026-12-21 05:00 | 2 | 3 |
| 2026-12-21 06:00 | 7 | 10 |
| 2026-12-21 07:00 | 5 | 7 |
| 2026-12-21 08:00 | 7 | 11 |
| 2026-12-21 09:00 | 6 | 9 |
| 2026-12-21 10:00 | 6 | 10 |
| 2026-12-21 11:00 | 2 | 4 |
| 2026-12-21 12:00 | 4 | 6 |
| 2026-12-21 13:00 | 5 | 5 |
| 2026-12-21 14:00 | 6 | 6 |
| 2026-12-21 15:00 | 4 | 4 |

## Refus encore comptés après application (détail)

| Heure UTC | Identité | Service | Appel | Code | Région |
|---|---|---|---|---|---|
| 2026-12-21 13:48 | Config | mediatailor.amazonaws.com | ListChannels | AccessDenied | eu-north-1 |
| 2026-12-21 13:48 | Config | guardduty.amazonaws.com | ListDetectors | AccessDenied | eu-north-1 |
| 2026-12-21 13:48 | Config | kafka.amazonaws.com | ListConfigurations | AccessDenied | eu-north-1 |
| 2026-12-21 13:48 | Config | appmesh.amazonaws.com | ListMeshes | AccessDenied | eu-north-1 |
| 2026-12-21 13:48 | Config | mediapackagev2.amazonaws.com | ListChannelGroups | AccessDenied | eu-north-1 |
| 2026-12-21 14:48 | Config | mediatailor.amazonaws.com | ListPlaybackConfigurations | AccessDenied | eu-north-1 |
| 2026-12-21 14:48 | Config | transfer.amazonaws.com | ListServers | AccessDenied | eu-north-1 |
| 2026-12-21 14:48 | Config | emr-containers.amazonaws.com | ListVirtualClusters | AccessDenied | eu-north-1 |
| 2026-12-21 14:48 | Config | dms.amazonaws.com | DescribeCertificates | AccessDenied | eu-north-1 |
| 2026-12-21 14:48 | Config | medialive.amazonaws.com | ListSdiSources | AccessDenied | eu-north-1 |
| 2026-12-21 14:48 | Config | arc-zonal-shift.amazonaws.com | GetAutoshiftObserverNotificationStatus | AccessDenied | eu-north-1 |
| 2026-12-21 15:48 | Config | medialive.amazonaws.com | ListSignalMaps | AccessDenied | eu-north-1 |
| 2026-12-21 15:48 | Config | appmesh.amazonaws.com | ListMeshes | AccessDenied | eu-north-1 |
| 2026-12-21 15:50 | Config | guardduty.amazonaws.com | ListDetectors | AccessDenied | eu-north-1 |
| 2026-12-21 15:50 | Config | resiliencehub.amazonaws.com | ListApps | AccessDenied | eu-north-1 |

## Détail complet par appel

### Avant

```
Config cloudcontrolapi.amazonaws.com ListResources AccessDenied eu-north-1 106
sans ARN (OIDC) sts.amazonaws.com AssumeRoleWithWebIdentity AccessDenied eu-north-1 12
Org tagging.amazonaws.com GetResources AccessDenied us-east-1 12
Config appmesh.amazonaws.com ListMeshes AccessDenied eu-north-1 11
Config guardduty.amazonaws.com ListDetectors AccessDenied eu-north-1 10
Org pricingplanmanager.amazonaws.com ListSubscriptions AccessDenied us-east-1 10
Config mediapackagev2.amazonaws.com ListChannelGroups AccessDenied eu-north-1 9
Config quicksight.amazonaws.com DescribeAccountSubscription AccessDenied eu-north-1 8
Config pcs.amazonaws.com ListClusters AccessDenied eu-north-1 6
Config mediaconnect.amazonaws.com ListFlows AccessDenied eu-north-1 6
Config kinesis.amazonaws.com ListStreams AccessDenied eu-north-1 6
Config pca-connector-scep.amazonaws.com ListConnectors AccessDenied eu-north-1 4
Config fis.amazonaws.com ListExperimentTemplates AccessDenied eu-north-1 4
Config cleanrooms.amazonaws.com ListMemberships AccessDenied eu-north-1 4
Config kafka.amazonaws.com ListClusters AccessDenied eu-north-1 4
Config pca-connector-ad.amazonaws.com ListDirectoryRegistrations AccessDenied eu-north-1 4
Config mediapackage.amazonaws.com ListPackagingGroups AccessDenied eu-north-1 4
Config acm-pca.amazonaws.com ListCertificateAuthorities AccessDenied eu-north-1 4
Config transfer.amazonaws.com ListServers AccessDenied eu-north-1 4
Config mediatailor.amazonaws.com ListSourceLocations AccessDenied eu-north-1 4
Config medialive.amazonaws.com ListMultiplexes AccessDenied eu-north-1 3
Config quicksight.amazonaws.com ListDataSets AccessDenied eu-north-1 3
Config kafka.amazonaws.com ListClustersV2 AccessDenied eu-north-1 3
Config pca-connector-ad.amazonaws.com ListConnectors AccessDenied eu-north-1 3
Config mediatailor.amazonaws.com ListChannels AccessDenied eu-north-1 3
Config medialive.amazonaws.com ListCloudWatchAlarmTemplateGroups AccessDenied eu-north-1 2
Config license-manager.amazonaws.com ListLicenses AccessDenied eu-north-1 2
Config memorydb.amazonaws.com DescribeSubnetGroups AccessDenied eu-north-1 2
Config dms.amazonaws.com DescribeMigrationProjects AccessDenied eu-north-1 2
Config dms.amazonaws.com DescribeReplicationSubnetGroups AccessDenied eu-north-1 2
Config groundstation.amazonaws.com ListConfigs AccessDenied eu-north-1 2
Config codeguru-profiler.amazonaws.com ListProfilingGroups AccessDenied eu-north-1 2
Config firehose.amazonaws.com ListDeliveryStreams AccessDenied eu-north-1 2
Config rolesanywhere.amazonaws.com ListProfiles AccessDenied eu-north-1 2
Config transfer.amazonaws.com ListConnectors AccessDenied eu-north-1 2
Config codeguru-reviewer.amazonaws.com ListRepositoryAssociations AccessDenied eu-north-1 2
Config rolesanywhere.amazonaws.com ListCrls AccessDenied eu-north-1 2
Config dms.amazonaws.com DescribeReplicationInstances AccessDenied eu-north-1 2
Config inspector2.amazonaws.com ListCodeSecurityScanConfigurations AccessDenied eu-north-1 2
Config m2.amazonaws.com ListEnvironments AccessDenied eu-north-1 2
Config dms.amazonaws.com DescribeEventSubscriptions AccessDenied eu-north-1 2
Config emr-serverless.amazonaws.com ListApplications AccessDenied eu-north-1 2
Config detective.amazonaws.com ListOrganizationAdminAccounts AccessDenied eu-north-1 2
Config neptune-graph.amazonaws.com ListGraphSnapshots AccessDenied eu-north-1 2
Config transfer.amazonaws.com ListWorkflows AccessDenied eu-north-1 2
Config securityhub.amazonaws.com GetEnabledStandards AccessDenied eu-north-1 2
Config quicksight.amazonaws.com ListOAuthClientApplications AccessDenied eu-north-1 2
Config transfer.amazonaws.com ListProfiles AccessDenied eu-north-1 2
Config groundstation.amazonaws.com ListDataflowEndpointGroups AccessDenied eu-north-1 2
Config medialive.amazonaws.com ListEventBridgeRuleTemplateGroups AccessDenied eu-north-1 2
Config mediaconnect.amazonaws.com ListRouterInputs AccessDenied eu-north-1 2
Config kafkaconnect.amazonaws.com ListCustomPlugins AccessDenied eu-north-1 2
Config redshift.amazonaws.com DescribeIntegrations AccessDenied eu-north-1 2
Config mediapackage.amazonaws.com ListPackagingConfigurations AccessDenied eu-north-1 2
Config dms.amazonaws.com DescribeEndpoints AccessDenied eu-north-1 2
Config redshift.amazonaws.com DescribeEndpointAuthorization AccessDenied eu-north-1 2
Config transcribe.amazonaws.com ListVocabularyFilters AccessDenied eu-north-1 2
Config securityhub.amazonaws.com DescribeHub AccessDenied eu-north-1 2
Config macie2.amazonaws.com GetMacieSession AccessDenied eu-north-1 2
Config redshift.amazonaws.com DescribeScheduledActions AccessDenied eu-north-1 2
Config transfer.amazonaws.com ListWebApps AccessDenied eu-north-1 2
Config detective.amazonaws.com ListGraphs AccessDenied eu-north-1 2
Config redshift.amazonaws.com DescribeEndpointAccess AccessDenied eu-north-1 2
Config mediaconnect.amazonaws.com ListRouterNetworkInterfaces AccessDenied eu-north-1 2
Config rolesanywhere.amazonaws.com ListTrustAnchors AccessDenied eu-north-1 2
Config medialive.amazonaws.com ListCloudWatchAlarmTemplates AccessDenied eu-north-1 2
Config dms.amazonaws.com DescribeReplicationTasks AccessDenied eu-north-1 2
ResourceExplorer cloudcontrolapi.amazonaws.com ListResources AccessDenied eu-north-1 2
Config kafka.amazonaws.com ListVpcConnections AccessDenied eu-north-1 2
Config license-manager.amazonaws.com ListDistributedGrants AccessDenied eu-north-1 2
Config braket.amazonaws.com SearchSpendingLimits AccessDenied eu-north-1 2
Config kinesisanalytics.amazonaws.com ListApplications AccessDenied eu-north-1 2
Config cleanrooms.amazonaws.com ListConfiguredTables AccessDenied eu-north-1 2
Config kafkaconnect.amazonaws.com ListConnectors AccessDenied eu-north-1 2
Config medialive.amazonaws.com ListEventBridgeRuleTemplates AccessDenied eu-north-1 2
Config elasticmapreduce.amazonaws.com ListStudios AccessDenied eu-north-1 2
Config elasticmapreduce.amazonaws.com ListSecurityConfigurations AccessDenied eu-north-1 2
Config cleanrooms.amazonaws.com ListCollaborations AccessDenied eu-north-1 2
Config mediaconnect.amazonaws.com ListBridges AccessDenied eu-north-1 2
Config groundstation.amazonaws.com ListMissionProfiles AccessDenied eu-north-1 2
ResourceExplorer license-manager.amazonaws.com ListLicenseConfigurations AccessDenied eu-north-1 1
Config-Describe redshift.amazonaws.com DescribeClusterParameterGroups AccessDenied eu-north-1 1
Config cleanrooms-ml.amazonaws.com ListTrainingDatasets AccessDenied eu-north-1 1
Config cloud9.amazonaws.com ListEnvironments AccessDenied eu-north-1 1
ResourceExplorer license-manager.amazonaws.com ListLicenseAssetGroups AccessDenied eu-north-1 1
Config-Describe redshift.amazonaws.com DescribeClusters AccessDenied eu-north-1 1
Config-Describe redshift.amazonaws.com DescribeClusterSubnetGroups AccessDenied eu-north-1 1
Config-Describe redshift.amazonaws.com DescribeClusterSnapshots AccessDenied eu-north-1 1
Config cleanrooms-ml.amazonaws.com ListConfiguredModelAlgorithms AccessDenied eu-north-1 1
Config resiliencehub.amazonaws.com ListApps AccessDenied eu-north-1 1
Config access-analyzer.amazonaws.com ListAnalyzers AccessDenied eu-north-1 1
ResourceExplorer macie2.amazonaws.com ListCustomDataIdentifiers AccessDenied eu-north-1 1
Config kafka.amazonaws.com ListConfigurations AccessDenied eu-north-1 1
Config medialive.amazonaws.com ListSignalMaps AccessDenied eu-north-1 1
ResourceExplorer cloud9.amazonaws.com ListEnvironments AccessDenied eu-north-1 1
Config guardduty.amazonaws.com ListMalwareProtectionPlans AccessDenied eu-north-1 1
Config transfer.amazonaws.com ListCertificates AccessDenied eu-north-1 1
Config medialive.amazonaws.com ListSdiSources AccessDenied eu-north-1 1
Config mediatailor.amazonaws.com ListPlaybackConfigurations AccessDenied eu-north-1 1
Config inspector2.amazonaws.com ListFilters AccessDenied eu-north-1 1
```

### Après

```
Config cloudcontrolapi.amazonaws.com ListResources AccessDenied eu-north-1 6
Config appmesh.amazonaws.com ListMeshes AccessDenied eu-north-1 2
Config guardduty.amazonaws.com ListDetectors AccessDenied eu-north-1 2
Config resiliencehub.amazonaws.com ListApps AccessDenied eu-north-1 1
Config mediapackagev2.amazonaws.com ListChannelGroups AccessDenied eu-north-1 1
Config transfer.amazonaws.com ListServers AccessDenied eu-north-1 1
Config kafka.amazonaws.com ListConfigurations AccessDenied eu-north-1 1
Config medialive.amazonaws.com ListSignalMaps AccessDenied eu-north-1 1
Config medialive.amazonaws.com ListSdiSources AccessDenied eu-north-1 1
Config mediatailor.amazonaws.com ListPlaybackConfigurations AccessDenied eu-north-1 1
Config dms.amazonaws.com DescribeCertificates AccessDenied eu-north-1 1
Config emr-containers.amazonaws.com ListVirtualClusters AccessDenied eu-north-1 1
Config mediatailor.amazonaws.com ListChannels AccessDenied eu-north-1 1
Config arc-zonal-shift.amazonaws.com GetAutoshiftObserverNotificationStatus AccessDenied eu-north-1 1
```
