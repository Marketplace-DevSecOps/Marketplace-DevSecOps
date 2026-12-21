# Déploiement continu et retour arrière en staging

Nouvelle fiche du 21 décembre 2026. [Déploiement 50704621118](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50704621118) sur `5121a7a318fe2a7a0e09493289805a2d1f89c7c5`. Les étapes GitHub Actions confirment le succès de la construction, de Trivy, du contrôle CI sur ce SHA, de la publication ECR, du déploiement SSM, du test CloudFront et du DAST. L’étape de restauration a été ignorée. Le [run 50702591693](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50702591693) a échoué au scan API après le déploiement. Il ne démontre pas un retour arrière.

Dans `.github/workflows/deploy-aws.yml`, le job de déploiement dépend de `build-scan` et `ci-gate`. Le shell explicite `bash` active `-eo pipefail` pour propager les erreurs malgré `tee`. Dans `infra/deploy/deploy.sh`, Compose attend les services avec `--wait`, puis le proxy local doit répondre sur `/api/v1/health` en 45 tentatives au plus (délai HTTP de 3 s, pause de 2 s). Si la nouvelle version échoue, le script tente de rétablir la version courante. Après succès SSM, `infra/deploy/smoke-test.sh` contrôle notamment la santé, HSTS, les catégories, les sessions et la création puis la suppression d’un produit. Si ce test échoue, Actions lance `.github/scripts/ssm-deploy.sh rollback`. Le schéma reste inchangé lors de la restauration.

## Exercice réservé à Mohamed, non exécuté

1. Obtenir l’accord explicite du propriétaire, une fenêtre sans autre déploiement et une revue de la modification temporaire. Limiter la cible à staging. Vérifier la disponibilité des images du tag courant, l’absence de changement de schéma et la procédure de secours dans [le runbook](../../../aws/RUNBOOK.md). Arrêter en cas de doute.
2. Dans un terminal Bash autorisé pour staging, relever le tag courant A et la santé initiale.

```bash
export AWS_REGION=eu-north-1 SSM_DOCUMENT=marketplace-staging-deploy
export INSTANCE_ID="$(gh variable get STAGING_INSTANCE_ID)"
export BASE_URL=https://dgycldtteiz6x.cloudfront.net
bash .github/scripts/ssm-deploy.sh status
curl -fsS "$BASE_URL/api/v1/health" | jq -e '.status == "ok"'
```

3. [PR #43](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/43), brouillon demo/rollback → staging préparé le 21/12, étiquette « Demo rollback — do not merge into develop ». Aucune demande de fusion. Le commit 27e3b83 ajoute une seule ligne après le contrôle de santé, avant les opérations métier. Syntaxe Bash validée, exercice non exécuté. Après la promotion normale, vérifier de nouveau les écarts, la santé et les contrôles de la PR. N’autoriser l’exercice qu’avec accord explicite et disponibilité simultanée du responsable et du relecteur pour la récupération.

```bash
git fetch origin staging develop demo/rollback
git diff --stat origin/staging...origin/demo/rollback
git diff origin/staging...origin/demo/rollback -- infra/deploy/smoke-test.sh
gh pr checks 43
curl -fsS "$BASE_URL/" -o /dev/null
```

4. Après accord et fusion par le mainteneur uniquement, suivre le run du SHA B. Confirmer le succès du déploiement SSM puis le refus volontaire et la réussite de la restauration automatique. Le run global doit échouer. Ne pas relancer B. Vérifier le retour au tag A, la santé et la racine Web. En cas de panne, engager immédiatement le runbook de secours et interrompre l’exercice au plus tard après dix minutes. Ne pas attendre la fin d’une CI en cas d’indisponibilité.

```bash
gh run list -w deploy-aws.yml -b staging -L 3
read -r -p 'Run du SHA B : ' RUN
gh run view "$RUN" --json headSha,conclusion,jobs,url
gh run download "$RUN" -n deploy-logs -D "preuve-$RUN"
bash .github/scripts/ssm-deploy.sh status
curl -fsS "$BASE_URL/api/v1/health" | jq -e '.status == "ok"'
curl -fsS "$BASE_URL/" -o /dev/null
```

5. Annuler le changement temporaire depuis une copie propre, après intégration de #43 uniquement. Vérifier que le commit à annuler ne porte que l’assertion, avec le SHA réellement intégré en cas de squash. Pour une fusion avec deux parents, utiliser le commit simple de la branche, jamais le commit de fusion sans vérification du parent. Requérir une revue et une fusion par un mainteneur autorisé.

```bash
git fetch origin staging
git switch --no-track -c revert/rollback-demo origin/staging
git show --stat 27e3b83
git revert --no-edit 27e3b83
git diff --stat origin/staging HEAD
git push -u origin revert/rollback-demo
gh pr create --base staging --head revert/rollback-demo --reviewer erraguibiabdelilah --title "Rétablir le contrôle de livraison normal" --body "Retrait de la seule assertion temporaire. Refs #38"
```

6. Sur le run de récupération, vérifier le succès des étapes, la santé et la racine comme en 4. Exécuter `git fetch origin staging develop` puis `git diff --exit-code origin/develop origin/staging`. Examiner tout écart. Archiver les deux URL, les heures UTC, tags, versions et extraits expurgés de previous-deploy.txt, deploy-output.txt, smoke-output.txt et rollback-output.txt. Clôturer #38 uniquement après validation.

Le 21/12, 26 contrôles de la [PR de préparation](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/43/checks) réussis sur 27e3b83, dont la [CI](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50718248097). Le statut est toujours brouillon, sans demande de revue. Aucune exécution du déploiement, de la restauration ni de la récupération de démonstration.

## Procédure du matin (démonstration du retour arrière)

Statut de la PR #43 vérifié le 21/12 : brouillon ouvert, `MERGEABLE`, état `CLEAN` face au `staging` courant (`5121a7a`). Le différentiel `origin/staging...origin/demo/rollback` ne contient qu'une ligne dans `infra/deploy/smoke-test.sh`. Aucune branche `demo/rollback-v2` n'est nécessaire. Cette procédure n'a pas été exécutée. Elle suppose l'accord de Mohamed et la présence d'un relecteur.

1. Avant toute fusion, relancer le contrôle de validité :
   ```bash
   git fetch origin staging develop demo/rollback
   git diff --stat origin/staging...origin/demo/rollback   # attendu : 1 fichier, 1 insertion
   gh pr view 43 --json isDraft,mergeable,mergeStateStatus
   ```
   Si `mergeable` n'est plus `MERGEABLE`, créer `demo/rollback-v2` depuis `origin/staging`, y rejouer la ligne du commit `27e3b83`, ouvrir une nouvelle PR brouillon, puis fermer #43 avec un commentaire (sans push forcé).
2. Fusionner la PR de promotion `develop` → `staging` (relecteur autre que l'auteur). Attendre le déploiement vert du workflow `deploy-aws.yml` sur `staging`, puis noter le tag A et l'URL du run :
   ```bash
   gh run list -w deploy-aws.yml -b staging -L 1
   bash .github/scripts/ssm-deploy.sh status
   curl -fsS https://dgycldtteiz6x.cloudfront.net/api/v1/health | jq -e '.status == "ok"'
   curl -fsS https://dgycldtteiz6x.cloudfront.net/ -o /dev/null
   ```
3. Passer la PR #43 en « Ready for review », puis la faire fusionner par un mainteneur (`gh pr ready 43`, fusion par le mainteneur uniquement).
4. Suivre le run déclenché par le SHA B (`gh run watch <RUN>`). Résultats attendus dans l'ordre : déploiement SSM réussi, échec volontaire du test de fumée (`smoke-test.sh`), exécution de l'étape de restauration automatique `ssm-deploy.sh rollback`, run global en échec. Ne pas relancer le run. Interrompre l'exercice après dix minutes d'indisponibilité et appliquer le runbook.
5. Contrôler la santé après la restauration :
   ```bash
   bash .github/scripts/ssm-deploy.sh status          # tag A rétabli
   curl -fsS https://dgycldtteiz6x.cloudfront.net/api/v1/health | jq -e '.status == "ok"'
   curl -fsS https://dgycldtteiz6x.cloudfront.net/ -o /dev/null
   ```
6. Ouvrir la PR d'annulation `revert/rollback-demo` (étape 5 ci-dessus, `git revert` du seul commit de l'assertion), la faire relire puis fusionner par un mainteneur. Attendre le déploiement vert qui en résulte.
7. Vérifier à nouveau la santé et la racine comme à l'étape 5, puis `git diff --exit-code origin/develop origin/staging`.
8. Capturer les preuves : URL du run de promotion, du run B (échec avec restauration), du run de récupération, URL de #43 et de la PR d'annulation, heures UTC, tags A et B, et `gh run download <RUN> -n deploy-logs` (extraits expurgés de `previous-deploy.txt`, `deploy-output.txt`, `smoke-output.txt`, `rollback-output.txt`). Ne jamais publier de secret, d'identifiant de compte AWS, d'adresse e-mail ou d'adresse IP.