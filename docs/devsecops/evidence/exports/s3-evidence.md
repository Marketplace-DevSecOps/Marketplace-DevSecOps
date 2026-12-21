# Compartiment de preuves S3 — inventaire

Export en lecture seule du 2026-12-21 16:12:40 UTC, compte <compte-aws>. Données brutes conservées hors Git (.agents/), seules les synthèses anonymisées sont versionnées.

Compartiment marketplace-staging-evidence-<compte-aws>-eu-north-1 (privé, `aws s3api list-objects-v2`). 90 objets.

| Commit | Objets | Taille totale | Dossiers | Dernier dépôt UTC |
|---|---|---|---|---|
| 5121a7a318fe | 17 | 3.74 Mio | deploy, zap | 2026-12-21 01:21:01 |
| cc2e80421947 | 13 | 1.00 Mio | deploy | 2026-12-21 00:54:05 |
| 2755a4bf0e6c | 17 | 3.65 Mio | deploy, zap | 2026-12-20 19:43:28 |
| 1e2948955bbc | 17 | 3.66 Mio | deploy, zap | 2026-12-20 18:59:30 |
| 326ef39c7983 | 13 | 0.92 Mio | deploy | 2026-12-20 18:25:37 |
| 880083a20d35 | 13 | 1.16 Mio | deploy | 2026-12-20 18:01:55 |

Les deux déploiements les plus récents sont exportés : [5121a7a](5121a7a318fe2a7a0e09493289805a2d1f89c7c5/summary.md), [cc2e804](cc2e80421947298933762d2c8f57e4d2a9ecb05f/summary.md). 5121a7a est la tête actuelle de la branche staging.

Les SBOM CycloneDX complets (jusqu’à 0,6 Mio par image) ne sont pas recopiés : seuls leur taille, leur nombre de composants et leurs empreintes SHA-256 figurent dans les synthèses. Les rapports HTML ZAP (jusqu’à 2 Mio) ne sont pas téléchargés.
