# SonarCloud sur pull request (PR #48)

Date de l'observation : 21/12/2026. PR : https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/48

## Le contrôle s'exécute sur la PR

Oui. Depuis la fusion de la PR #45, l'étape SonarCloud du job `SAST and SonarQube analysis` (workflow `Continuous Integration`) s'exécute sur les PR du même dépôt, et le contrôle `SonarCloud Code Analysis` remonte sur la PR.

- Tableau de bord de la PR : https://sonarcloud.io/dashboard?id=Marketplace-DevSecOps_Marketplace-DevSecOps&pullRequest=48
- Job CI (dernière exécution) : https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50824467036/job/156858776424

## Résultat : porte qualité en échec (ERROR)

Relevé par l'API publique `api/qualitygates/project_status` sur le dernier commit analysé.

| Condition (nouveau code) | Seuil | Valeur | Statut |
| --- | --- | --- | --- |
| Note de fiabilité | A | A | OK |
| Note de sécurité | A | A | OK |
| Note de maintenabilité | A | A | OK |
| Couverture | >= 80 % | 0,0 % | ERROR |
| Duplication | <= 3 % | 0,0 % | OK |
| Points sensibles revus | 100 % | 100 % | OK |

## Historique et corrections

1. Première analyse : note de sécurité C à cause d'une alerte `githubactions:S8541` (installation `pip` sans `--only-binary :all:`) dans `.github/workflows/ai-security-review.yml`. Corrigée par le commit « fix(ci): install semgrep with --only-binary :all: ... » ; la note passe à A.
2. Couverture à 0 % : non corrigée, voir ci-dessous.

## Cause restante et blocage

Les 57 lignes à couvrir viennent de `.github/ai/review-lib.mjs` (31) et `.github/ai/review.mjs` (26). Le test hors ligne `.github/ai/review-lib.test.mjs` réussit (5 tests) mais le job `test-operations` de `ci.yml` ne lance que `wait-for-ci.test.mjs` et `normalize-coverage.test.mjs`, donc aucun rapport lcov ne contient ces fichiers. `ci.yml` et `sonar-project.properties` appartiennent à Abdelilah et n'ont pas été modifiés. Action proposée dans `docs/devsecops/human-actions.md`. Statut : la porte qualité reste en échec tant que cette action n'est pas faite ; aucune alerte n'a été supprimée ni aucun seuil modifié.