# Index des modèles de menaces

Nouveau document du 21 décembre 2026. Base examinée `5121a7a`. L’index rassemble les analyses existantes et le nouveau modèle Web.

| Périmètre | Modèle | Frontière à revoir dès la conception |
|---|---|---|
| API et données | [STRIDE backend](../backend/stride.md) | Authentification, autorisation objet, stockage et services externes |
| Navigateur | [STRIDE Web](../web/stride.md) | DOM, cookies, API, messagerie, CSP et POST présigné |
| Application Expo | [STRIDE mobile](../anas/stride.md) | Terminal, stockage local et appels API |
| Infrastructure | [STRIDE cloud](../aws/threat-model-cloud.md) | CloudFront, origine, instance, secrets et détection |
| CI/CD | [STRIDE cloud, sections 2.1 et 2.5](../aws/threat-model-cloud.md) | Confiance GitHub vers AWS et chaîne d’approvisionnement |

Pour chaque modification de frontière, identifier l’actif et la menace avant de coder, puis associer au modèle la mesure, le test et le risque résiduel. Pour un flux partagé, vérifier les deux côtés. Ainsi, le POST d’image exige la vérification du navigateur, du traitement API et des droits S3.
