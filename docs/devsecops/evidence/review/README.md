# Revue — nouvelle vérification du 21/12/2026

Le dépôt redirige vers Marketplace-DevSecOps/Marketplace-DevSecOps. Les quatre comptes de CODEOWNERS figurent dans les contributeurs et la liste des personnes assignables. L’auteur du correctif infra 12759b4 correspond à edothecreator. Les règles spécifiques Docker en fin de fichier priment sur les répertoires. La checklist couvre validation, BOLA, secrets, dépendances, journaux et code assisté.

Configuration dans 6ff5b98. La [PR unique #44](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/44) cible develop. La demande de revue à erraguibiabdelilah est confirmée dans reviewRequests. La cible ci du Dockerfile est explicitement signalée. La protection et l’approbation effective sont prouvées depuis le 21/12/2026 (sections ci-dessous). Le [brouillon #43](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/43) est réservé à staging.

## Protection de branche appliquée — 21/12/2026

Appliquée par l’administrateur edothecreator via l’API GitHub sur `develop` et `staging`. Exports bruts de l’API (aucun jeton ni secret, vérifié par recherche) : [develop](branch-protection-develop-export.json) et [staging](branch-protection-staging-export.json).

| Réglage | Valeur |
|---|---|
| Approbations requises | 1 |
| Rejet des revues périmées | oui |
| Approbation du dernier push requise | oui |
| Règles valables pour les administrateurs (enforce_admins) | oui |
| Contrôles d’état requis | 13 (dont Secret scanning, SAST and SonarQube analysis, Semgrep ERROR, ESLint, tests et couverture, SCA, build, Terraform, Trivy) |
| Force push et suppression | interdits |
| Propriétaires de code obligatoires, signatures, historique linéaire | non |

## Effet observé : PR approuvées par un membre indépendant, fusionnées sous protection

Relevé du 22/12/2026 par `gh pr view N --json reviews,mergedBy,mergedAt`. Toutes ces PR ont été fusionnées après la mise en place de la protection, avec l’approbation d’anasIRISI, distinct de l’auteur.

| PR | Cible | Objet | Approbation (UTC) | Fusion (UTC) | Fusionnée par |
|---|---|---|---|---|---|
| [#65](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/65) | develop | CI : allowlist Gitleaks ciblée, tests .github/ai en CI | 19:18:03 | 19:18:16 | anasIRISI |
| [#64](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/64) | develop | Scan de correctifs hebdomadaire + t3.small (incident) | 19:19:21 | 19:41:39 | edothecreator |
| [#62](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/62) | develop | Refonte Web | 20:13:57 | 20:14:10 | anasIRISI |
| [#63](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/63) | develop | Refonte mobile | 20:15:10 | 20:15:38 | anasIRISI |
| [#68](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/68) | develop | Correctif Sonar S7727 | 20:42:52 | 20:44:36 | edothecreator |
| [#69](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/69) | develop | plist GHSA-rwwr-mcmf-whxp | 21:13:57 | 21:14:34 | edothecreator |
| [#66](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/66) | staging | Promotion develop → staging | 21:28:25 | 21:28:37 | edothecreator |
| [#70](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/70) | develop | parse5 + mysql2 (SCA HIGH) | 21:46:45 | 21:55:43 | edothecreator |
| [#71](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/71) | staging | Promotion des correctifs SCA | 22:08:19 | 22:08:32 | edothecreator |

Sur #66, une première approbation d’anasIRISI apparaît à l’état `DISMISSED` (20:43:39 UTC) avant l’approbation finale de 21:28:25. C’est le comportement attendu du réglage « rejet des revues périmées » après un nouveau push. Le réglage n’a pas été testé par une tentative de fusion sans approbation, car tous les fusionnements observés avaient leur approbation.

La pratique passe à `[X]` : la configuration est en place et son effet est observé sur neuf PR.