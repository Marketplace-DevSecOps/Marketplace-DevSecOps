# Infrastructure AWS (Terraform)

Code uniquement : rien n'est applique par le depot ni par la CI. Terraform est execute depuis le poste de Mohamed.
Region principale : `eu-north-1`. `us-east-1` sert uniquement au WAF CloudFront et a ses logs (alias de provider `us_east_1`).

```
infra/
  bootstrap/   pile a etat local, execute une fois : bucket S3 d'etat
  main/        pile principale, etat distant dans le bucket ci-dessus
  scripts/     preflight.ps1 (lecture seule), teardown.ps1 (a venir)
```

## Prerequis

- Terraform >= 1.10 (verrouillage natif S3 `use_lockfile`), AWS CLI v2.
- Region par defaut du CLI : `aws configure set region eu-north-1`.
- Preflight en lecture seule, a lancer avant tout `apply` :

```powershell
pwsh ./infra/scripts/preflight.ps1
```

## 1. Bootstrap (une seule fois, etat local)

```powershell
cd infra/bootstrap
terraform init
terraform plan -out bootstrap.tfplan
terraform apply bootstrap.tfplan
terraform output -raw state_bucket_name
```

Le fichier d'etat local (`terraform.tfstate`) est ignore par git. Il ne contient pas de secret.

## 2. Pile principale

Le nom du bucket contient l'identifiant du compte : il est passe a l'initialisation, pas ecrit dans le code.

```powershell
cd infra/main
$bucket = terraform -chdir=../bootstrap output -raw state_bucket_name
terraform init -backend-config="bucket=$bucket"
terraform fmt -recursive
terraform validate
terraform plan -out main.tfplan      # a relire avant d'appliquer
terraform apply main.tfplan
```

Variables utiles : `-var alert_email=...`, `-var budget_usd=25`, `-var enable_waf=false`.
La valeur par defaut de `github_repository` est `Marketplace-DevSecOps/Marketplace-DevSecOps` (verifiee avec `gh repo view --json nameWithOwner`) : elle entre dans la condition `sub` de la confiance OIDC.

## Verification locale sans AWS

```powershell
foreach ($d in 'infra/bootstrap','infra/main') {
  terraform -chdir=$d fmt -recursive -check
  terraform -chdir=$d init -backend=false
  terraform -chdir=$d validate
}
```

## Etat et secrets

L'etat de `infra/main` contiendra les secrets generes (mots de passe, secrets JWT). Le bucket d'etat est donc chiffre, prive (blocage d'acces public), versionne et limite au TLS. Ne jamais commiter `*.tfstate*`, `*.tfplan` ni de `*.tfvars` contenant des secrets.

## Demantelement

Voir `docs/aws/cost-and-teardown.md` (a venir) : `terraform destroy` de `main`, export des preuves, puis destroy de `bootstrap` (`-var force_destroy=true` necessaire pour vider le bucket d'etat versionne).