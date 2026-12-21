# Analyse du plan de staging — 21 décembre 2026, phase A

Nouveau plan depuis infra/main avec backend S3, région eu-north-1 et adresse de notification fournie. Sortie complète privée hors Git, sous %LOCALAPPDATA%/tier1-review-d333d26/plan.txt. SHA-256 D2526458E81856581ED4014D8BA7ACB88AC726AFEB33BB3960B66AC7503CFA56. Ne pas publier le texte brut, le plan binaire ni le JSON.

**Décision : application non exécutée.** 0 création, 4 mises à jour sur place, 0 destruction, aucune substitution. La comparaison des attributs avant/après et des valeurs inconnues de terraform show -json donne les écarts suivants.

| Adresse | Seul attribut modifié | Analyse |
|---|---|---|
| aws_cloudwatch_log_metric_filter.cis["unauthorized-api-calls"] | pattern | Filtre large AccessDenied* ou *UnauthorizedOperation remplacé par la condition de efc8145. Seule la combinaison exacte session Config, cloudcontrolapi, ListResources, eu-north-1, AccessDenied est exclue. [Simulation déjà validée](README.md). |
| aws_cloudfront_distribution.main | viewer_certificate[0].minimum_protocol_version | TLSv1 → TLSv1.2_2021, avec cloudfront_default_certificate toujours vrai. Le [comportement AWS](https://docs.aws.amazon.com/cloudfront/latest/APIReference/API_ViewerCertificate.html) impose TLSv1 au certificat par défaut. La configuration souhaitée de cloudfront.tf ne prouve donc pas un renforcement effectif. |
| aws_iam_role_policy.deploy | policy | Document cible inconnu au plan. data.aws_iam_policy_document.deploy est marqué read_because_dependency_pending. La déclaration dans ecr_oidc.tf dépend de l’ARN de la distribution. La cause du recalcul est connue, l’équivalence des autorisations après recalcul ne peut pas être démontrée. |
| aws_s3_bucket_policy.media | policy | Document cible également inconnu. Même motif pour data.aws_iam_policy_document.media_bucket, dont la condition de media.tf référence l’ARN CloudFront. Cette adresse S3 est en outre hors de la liste autorisée. |

Aucun écart SSM. Aucun changement appliqué, aucune comparaison après application ni période d’observation après réglage. Le prochain plan devra rendre les deux documents comparables et respecter le périmètre autorisé. Ne pas contourner ce contrôle par ciblage ou ignore_changes.
