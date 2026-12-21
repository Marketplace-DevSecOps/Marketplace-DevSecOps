# Vérification différée A1 — alarme marketplace-staging-cis-unauthorized-api-calls

Export en lecture seule du 2026-12-21 16:12:40 UTC, compte <compte-aws>. Données brutes conservées hors Git (.agents/), seules les synthèses anonymisées sont versionnées.

Commande : `aws cloudwatch describe-alarm-history --alarm-name marketplace-staging-cis-unauthorized-api-calls --history-item-type StateUpdate` (eu-north-1), complétée par `get-metric-statistics` et les requêtes Logs Insights de [l’export CloudTrail](../exports/cloudtrail-denials.md). Filtre appliqué de 2026-12-21T13:40:03Z à 2026-12-21T13:40:17Z ([apply-a1.md](apply-a1.md)). Alarme : somme ≥ 1 sur 5 min, une période.

| Fenêtre | Durée observée | Passages OK→ALARM | Taux horaire |
|---|---|---|---|
| Avant : 2026-12-20T17:27:33.757Z (création) → 2026-12-21T13:40:03Z | 20.2 h | 22 | 1.09 |
| Après : 2026-12-21T13:40:17Z → 2026-12-21T16:12:40Z | 2.5 h | 3 | 1.18 |

Passages en ALARM après application : 13:49, 14:49, 15:49 UTC.

## Constat

Le nombre de passages en ALARM n’a pas diminué : l’alarme se déclenche toujours environ une fois par heure, vers hh:49. La fenêtre d’observation après application (2.5 h) est trop courte pour mesurer une baisse de taux, mais elle suffit à constater que le cycle horaire persiste.

Cause établie par les données : le filtre fait ce qui a été validé. Il écarte uniquement les ListResources cloudcontrolapi de la session Config en eu-north-1. Après application, la métrique horaire égale exactement le nombre de refus conservés par la simulation Logs Insights (voir le tableau horaire de l’export CloudTrail), et 6 ListResources ont été écartés. Mais la même découverte Config (ConfigResourceCompositionSession) produit chaque heure, vers hh:48, de 2 à 7 autres refus SCP sur d’autres services (appmesh ListMeshes, guardduty ListDetectors, mediatailor, medialive, transfer, dms…). Un seul suffit à franchir le seuil de 1.

Aucune modification supplémentaire n’a été faite : seul le filtre pré-approuvé était autorisé. Toute extension de l’exclusion (par exemple à toute la session Config pour les appels List*/Describe*/Get* en AccessDenied) réduirait la détection et relève d’une décision humaine : voir [human-actions](../../human-actions.md).
