# Revue — nouvelle vérification du 21/12/2026

Le dépôt redirige vers Marketplace-DevSecOps/Marketplace-DevSecOps. Les quatre comptes de CODEOWNERS figurent dans les contributeurs et la liste des personnes assignables. L’auteur du correctif infra 12759b4 correspond à edothecreator. Les règles spécifiques Docker en fin de fichier priment sur les répertoires. La checklist couvre validation, BOLA, secrets, dépendances, journaux et code assisté.

Configuration dans 6ff5b98. La [PR unique #44](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/44) cible develop. La demande de revue à erraguibiabdelilah est confirmée dans reviewRequests. La cible ci du Dockerfile est explicitement signalée. La protection et l’approbation effective restent à prouver selon [les actions humaines](../../human-actions.md). Le [brouillon #43](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/43) est réservé à staging.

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

Limite : cette preuve établit la configuration, pas son effet. La pratique reste `[~]` tant qu’une PR approuvée par une personne indépendante n’a pas été fusionnée sous cette protection.