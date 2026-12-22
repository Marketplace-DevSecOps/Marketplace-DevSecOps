# Preuve : surveillance quotidienne (scheduled-security.yml)

Date : 2026-12-21. Dépôt : Marketplace-DevSecOps/Marketplace-DevSecOps. Branche exécutée : `develop`.

## Exécutions manuelles (`workflow_dispatch`)

| Exécution | URL | npm | trivy | zap | Résultat |
|---|---|---|---|---|---|
| 1 | https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50813837557 | succès | succès | échec | échec |
| 2 | https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50817837926 | succès | succès | échec | échec |
| 3 (22/12 00:44 UTC, SHA 543c98a, après 796301c) | https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50937972870 | succès | succès | succès | **succès** |

L’exécution 3 est un dispatch manuel (`gh workflow run scheduled-security.yml --ref develop`), lancé parce qu’aucune exécution `schedule` n’avait encore eu lieu. Le job zap démarre bien sur `/index.html`, trouve 4 URL et termine par « Automation plan succeeded! », donc aucune alerte Medium ou plus. Ce n’est pas encore la preuve du cron.

## Cause racine de l'échec ZAP

Le plan `.github/zap/baseline.yaml` démarre l'araignée sur la racine `https://<cloudfront-staging>/`. Cette URL répond 404 sur staging
(la page d'entrée n'est servie que sous `/index.html`, `/api/v1/health` répond 200). Le job `spider` signale
« status code returned : 404 expected 200 », ce qui produit un avertissement d'automatisation ; `failOnWarning: true`
donne alors le code de sortie 2. Les alertes passives elles-mêmes n'ont pas été évaluées.

Correction (branche `feature/final-deliverables`) : l'URL de départ du contexte devient `.../index.html`.
La portée (`includePaths`), l'exclusion de `/api/v1/assistant` et les seuils ne changent pas.
Vérification de la correction : exécution locale de ZAP non exécutée (le démarrage du conteneur a bloqué sur ce poste) ;
la validation aura lieu à la première exécution sur `develop` après fusion de la branche.
Observation : la racine 404 de staging relève de la configuration CloudFront/Caddy, signalée dans `human-actions.md`.

## Dédoublonnage des incidents

Après l'exécution 1, l'incident n° 46 « [security] Surveillance quotidienne — zap » a été créé (label `security`).
Après l'exécution 2 (même composant en échec), la recherche par titre ne retourne toujours qu'un seul incident (n° 46),
mis à jour (corps référençant l'exécution 2, `updated_at` modifié). Verdict : dédoublonnage conforme, aucun doublon.
Les composants npm et trivy n'ont créé aucun incident (succès).

## Exécution planifiée

Cron `17 4 * * *` (UTC). Prochaine exécution attendue : 2026-12-22 à 04:17 UTC (05:17 heure du Maroc),
avec un retard possible de quelques minutes à une heure dû à la file GitHub. Elle ne s'exécute que depuis `develop`
La correction est fusionnée dans develop (796301c, vérifié par `git merge-base --is-ancestor`). Le 22/12 à 00:44 UTC, aucune exécution planifiée n'était encore visible. Preuve à relever : `gh run list --workflow scheduled-security.yml --event schedule`.