# Synthèse des preuves du déploiement cc2e804

Export en lecture seule du 2026-12-21 16:12:40 UTC, compte <compte-aws>. Données brutes conservées hors Git (.agents/), seules les synthèses anonymisées sont versionnées.

Source : s3://marketplace-staging-evidence-<compte-aws>-eu-north-1/cc2e80421947298933762d2c8f57e4d2a9ecb05f/. Données structurées : [summary.json](summary.json).

## Trivy (images, HIGH/CRITICAL)

| Image | OS | Cibles | Vulnérabilités |
|---|---|---|---|
| backend | alpine 3.24.4 | os-pkgs, lang-pkgs | 0 |
| migrate | alpine 3.24.4 | os-pkgs, lang-pkgs | 0 |
| web | alpine 3.24.4 | os-pkgs, lang-pkgs | 0 |

## SBOM CycloneDX

| SBOM | Taille | Format | Outil | Composants | SHA-256 |
|---|---|---|---|---|---|
| backend | 379 Kio | CycloneDX 1.6 | trivy 0.58.1 | 332 | `6683da59c4d2b8cf…` |
| migrate | 572 Kio | CycloneDX 1.6 | trivy 0.58.1 | 503 | `95de4d3219682fe9…` |
| web | 33 Kio | CycloneDX 1.6 | trivy 0.58.1 | 21 | `0b3fd1a101f5354a…` |

Fichiers complets non versionnés (taille cumulée 0.96 Mio) ; ils restent dans le compartiment de preuves.

## Gitleaks

0 fuite détectée (rapport `[]`).

## ZAP

Aucun rapport ZAP dans le compartiment pour ce commit : DAST non exécuté ou non déposé sur ce déploiement, aucune conclusion possible.

## Test de fumée

smoke OK, étapes : health ; security headers on the edge ; categories (reference data from deploy.sh) ; register ; login ; wrong password is refused (401) ; create product ; list products ; picture upload slot (presigned POST only, nothing is uploaded) ; assistant chat ; delete product ; unauthenticated write is refused (401).

Le fichier brut smoke-output.txt n’est pas recopié : il contient 3 lignes `::add-mask::` avec les valeurs générées pour le compte de test (voir [human-actions](../../../human-actions.md)).
