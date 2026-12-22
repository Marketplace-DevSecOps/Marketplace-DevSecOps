# Détection des vulnérabilités

Nouvelle synthèse du 21 décembre 2026. Révision contrôlée sur GitHub et dans ECR, région eu-north-1, `5121a7a318fe2a7a0e09493289805a2d1f89c7c5`. Les résultats ci-dessous sont historiques et ne préjugent pas des dépendances modifiées depuis.

## Chaîne de contrôle

| Étape | Seuil, portée et résultat observé |
|---|---|
| SCA du [run CI](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50704614660) | Installation par lockfile avec scripts désactivés, puis `npm audit --audit-level=high --json` sur backend, web et mobile. Trois réussites, blocage HIGH ou CRITICAL. Rapports `sca-reports/<composant>-npm-audit.json`. |
| Images du même run | Trivy sur les trois images release backend, web et mobile, code 1 pour HIGH ou CRITICAL. Trois réussites, sorties `trivy-<composant>.txt`. |
| [Infrastructure](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50704614660/job/156461167562) | Trivy config analyse `infra/` avec `infra/.trivyignore.yaml`, HIGH ou CRITICAL bloquant, réussite. Rapports `reports/trivy-iac.{json,txt}`. Checkov est informatif (`--soft-fail`). Le commit `cc2e804` documente l’exception SSE-S3 du compartiment média. |
| [Avant publication AWS](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50704621118/job/156461186986) | Trivy sur les archives des images d’exécution, migration et web, HIGH ou CRITICAL avec correctif disponible (`--ignore-unfixed`). Web est conditionnel à STAGING_URL. Les trois images sont présentes dans ECR. Contrôle réussi, rapports `reports/trivy-<tag>.{json,txt}`. |
| Après publication | ECR BASIC, `scan_on_push = true` dans `infra/main/ecr_oidc.tf` et valeur confirmée par `describe-repositories`. Aucun seuil ECR bloquant dans le workflow. |

### Lecture AWS sans modification

Les tags du dépôt `marketplace-backend` désignent des index OCI. La lecture directe par tag a retourné `ScanNotFoundException`. Pour chaque tag, la lecture du manifeste enfant a donné les résultats suivants.

| Tag (SHA complet ci-dessus) | Plateforme | imageScanStatus.status | findingSeverityCounts |
|---|---|---|---|
| SHA | linux/amd64 | COMPLETE | `{}` |
| migrate-SHA | linux/amd64 | COMPLETE | `{}` |
| web-SHA | linux/amd64 | COMPLETE | `{}` |

Reproduction PowerShell avec des droits de lecture ECR. La table vide indique qu’ECR n’a renvoyé aucun décompte par gravité dans ce périmètre.

```powershell
$sha = git rev-parse 5121a7a
foreach ($tag in $sha,"migrate-$sha","web-$sha") {
  $index = aws ecr batch-get-image --region eu-north-1 --repository-name marketplace-backend --image-ids imageTag=$tag --query 'images[0].imageManifest' --output text | ConvertFrom-Json
  foreach ($entry in $index.manifests) {
    if ($entry.platform.os -eq 'linux') {
      aws ecr describe-image-scan-findings --region eu-north-1 --repository-name marketplace-backend --image-id "imageDigest=$($entry.digest)" --query '[imageScanStatus.status,imageScanFindings.findingSeverityCounts]'
    }
  }
}
```

## Détection, correction et vérification

- **tar 7.5.22**. Le [journal du 95a693d](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50660865522/job/156323092737) montre 22 HIGH et 0 CRITICAL dans l’image de migration, dont CVE-2026-140118. Le déploiement a été ignoré. `97da51b`, intégré par `326ef39`, retire npm, npx et Corepack dans `infra/deploy/migrate.Dockerfile` et lance Prisma directement avec Node sous l’utilisateur node. Le [journal après correction](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50704621118/job/156461186986) indique 0 HIGH et 0 CRITICAL au seuil de ce contrôle.
- **sharp 0.34.5**. L’[audit backend en échec](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50694212917/job/156428298468), artefact 17393153393, contient trois avis HIGH. GHSA-f88m-g3jw-g9cj concerne les versions avant 0.35.0, GHSA-rgj7-g3m4-5g8c avant 0.35.4 et GHSA-wq5f-xc86-pv6w avant 0.35.5. `4d8ba4a` met à jour le manifeste vers `^0.35.6` et le lockfile. [Audit ultérieur réussi](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50704614660/job/156461167672).
- **plist (GHSA-rwwr-mcmf-whxp), mobile, 21/12/2026.** La [CI develop 50894965422](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50894965422) échoue sur [SCA - mobile](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50894965422/job/157100515141) : 11 avis HIGH issus de plist < 5.0.1 (chaîne expo > @expo/config-plugins > xcode > simple-plist). La [PR #69](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/69) ajoute un override npm `plist ^5.2.2`, approuvée par anasIRISI. La [CI develop 50900683819](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50900683819) est verte. La rétrogradation majeure proposée par npm (expo 52) a été écartée.
- **parse5 (GHSA-wp8c-jm64-5g84) et mysql2 (GHSA-f763-mv98-7rv9), 21/12/2026.** Après la fusion de #66, la [CI staging 50903384644](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50903384644) échoue. Rapports `sca-*-audit-cb6dc16…` de ce run : web 2 HIGH (parse5 < 8.1.1 via jsdom), mobile 4 HIGH (parse5 via jsdom, @types/jsdom, jest-environment-jsdom), backend 2 HIGH (mysql2 via prisma), 0 CRITICAL. Le déploiement est bloqué (voir [la fiche CI](../ci/README.md)). La [PR #70](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/70) ajoute les overrides `parse5 ^8.1.1` et `mysql2 ^3.25.0` (même version majeure), approuvée par anasIRISI. CI develop [50908516181](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50908516181) puis CI staging [50910910724](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50910910724) vertes, avec les trois SCA réussies. La [surveillance quotidienne 50937972870](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50937972870) confirme 0 HIGH avec npm audit et Trivy sur les trois lockfiles. Aucun seuil modifié, aucune exception ajoutée.
- **engine.io et cross-spawn**. Le [registre Phase 7, SEC-01 et SEC-02](../../../backend/security-register.md) établit les passages de 6.6.11 à 6.6.13 (`b5c1b72`, HIGH, GHSA-v775-f652-7rv6) et de 7.0.6 à 7.1.2 (`f9391a4`, CRITICAL, GHSA-ghv9-86vm-4v8m). `backend/tests/security/dependency-advisories.test.ts` protège les versions verrouillées. Le même audit backend ultérieur a réussi.
