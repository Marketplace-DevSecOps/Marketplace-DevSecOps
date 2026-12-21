# Synthèse des preuves du déploiement 5121a7a

Export en lecture seule du 2026-12-21 16:12:40 UTC, compte <compte-aws>. Données brutes conservées hors Git (.agents/), seules les synthèses anonymisées sont versionnées.

Source : s3://marketplace-staging-evidence-<compte-aws>-eu-north-1/5121a7a318fe2a7a0e09493289805a2d1f89c7c5/. Données structurées : [summary.json](summary.json).

## Trivy (images, HIGH/CRITICAL)

| Image | OS | Cibles | Vulnérabilités |
|---|---|---|---|
| backend | alpine 3.24.4 | os-pkgs, lang-pkgs | 0 |
| migrate | alpine 3.24.4 | os-pkgs, lang-pkgs | 0 |
| web | alpine 3.24.4 | os-pkgs, lang-pkgs | 0 |

## SBOM CycloneDX

| SBOM | Taille | Format | Outil | Composants | SHA-256 |
|---|---|---|---|---|---|
| backend | 379 Kio | CycloneDX 1.6 | trivy 0.58.1 | 332 | `659a8546e4c5d227…` |
| migrate | 572 Kio | CycloneDX 1.6 | trivy 0.58.1 | 503 | `90479bd678550802…` |
| web | 33 Kio | CycloneDX 1.6 | trivy 0.58.1 | 21 | `96f3df51234db8c2…` |

Fichiers complets non versionnés (taille cumulée 0.96 Mio) ; ils restent dans le compartiment de preuves.

## Gitleaks

0 fuite détectée (rapport `[]`).

## ZAP

### api-scan (ZAP 2.16.1)

| Risque (confiance) | Alerte | Occurrences |
|---|---|---|
| Low (High) | Unexpected Content-Type was returned | 150 |
| Low (High) | ZAP is Out of Date | 1 |
| Informational (High) | A Client Error response code was returned by the server | 1753 |
| Informational (High) | Authentication Request Identified | 1 |
| Informational (Medium) | Non-Storable Content | 12 |
| Informational (Low) | Re-examine Cache-control Directives | 4 |

### full-scan (ZAP 2.16.1)

| Risque (confiance) | Alerte | Occurrences |
|---|---|---|
| Medium (Medium) | Proxy Disclosure | 4 |
| Low (High) | ZAP is Out of Date | 1 |
| Informational (Medium) | Content-Type Header Missing | 4 |
| Informational (Medium) | Non-Storable Content | 4 |


## Test de fumée

smoke OK, étapes : health ; security headers on the edge ; categories (reference data from deploy.sh) ; register ; login ; wrong password is refused (401) ; create product ; list products ; picture upload slot (presigned POST only, nothing is uploaded) ; assistant chat ; delete product ; unauthenticated write is refused (401).

Le fichier brut smoke-output.txt n’est pas recopié : il contient 3 lignes `::add-mask::` avec les valeurs générées pour le compte de test (voir [human-actions](../../../human-actions.md)).
