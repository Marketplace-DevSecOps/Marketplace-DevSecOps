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

3. Pour la revue staging uniquement, préparer sur une copie propre du dernier état staging le changement ci-dessous. Le propriétaire le fait intégrer par le circuit de revue autorisé, sans poussée directe. Ne jamais promouvoir ce changement.

```bash
git fetch origin staging
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/staging)" && test -z "$(git status --porcelain)" || exit 1
sed -i '/^step "health"$/a fail "Exercice de restauration staging approuvé"' infra/deploy/smoke-test.sh
git diff -- infra/deploy/smoke-test.sh
git commit -m "test(staging): exercice temporaire de restauration" -- infra/deploy/smoke-test.sh
```

4. Après intégration approuvée, sélectionner le run du SHA B, vérifier un déploiement SSM réussi, une erreur volontaire du smoke test puis un rollback réussi. Le run global doit échouer. Ne pas relancer B.

```bash
gh run list -w deploy-aws.yml -b staging -L 3
read -r -p 'Identifiant du run B : ' RUN
gh run view "$RUN" --json headSha,conclusion,jobs,url
gh run download "$RUN" -n deploy-logs -D "preuve-$RUN"
bash .github/scripts/ssm-deploy.sh status
curl -fsS "$BASE_URL/api/v1/health" | jq -e '.status == "ok"'
```

5. Confirmer le retour au tag A et la santé publique avant tout autre déploiement. Sinon, suspendre les promotions et appliquer le runbook. Archiver l’accord, les heures UTC, le lien, les SHA, les extraits expurgés de `previous-deploy.txt`, `deploy-output.txt`, `smoke-output.txt`, `rollback-output.txt` et le message d’échec sur stderr dans Actions. Annuler la seule modification temporaire par revue (`git revert <SHA-du-commit-de-test>` pour un commit simple), attendre un nouveau run vert et vérifier la santé.
