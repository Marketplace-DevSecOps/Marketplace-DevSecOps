# Incident staging du 2026-12-21 : saturation par le scan de correctifs SSM

Chaîne de preuve : Pratique (Monitoring + Patch Management) → Outil (CloudWatch, SSM Patch Manager) → Détection (alarme) → Résultat (indisponibilité) → Action corrective (Terraform).

## Chronologie (UTC)

| Heure | Événement |
|---|---|
| 17:21 | CPU de l'instance `i-077f9bdedd0439508` (t3.micro) passe de ~3 % à 100 % |
| 17:27:58 | Démarrage de l'association SSM `AWS-RunPatchBaseline` (Operation=Scan), planifiée `rate(1 day)` |
| 17:35, 17:36 | Deux commandes `AWS-RunShellScript` d'origine non identifiée (à confirmer par l'équipe) |
| 17:51:54 | Alarme CloudWatch `marketplace-staging-ec2-cpu-high` → e-mail SNS |
| 17:58 | Premier redémarrage : sans effet, le scan reprend |
| ~18:10 | Annulation des commandes SSM `a640355a-9abd-46dc-bbc0-756fd671aff6`, `fc44e346…`, `a1c2b159…` |
| 18:15:50 | Second redémarrage |
| 18:20:21 | `/api/v1/health` → 200 |

## Cause

Le scan `dnf` de Patch Manager s'exécute à côté de PostgreSQL, du backend, du serveur web et de Caddy sur 1 Gio de RAM. L'instance sature (CPU et mémoire) et ne répond plus.

## Actions correctives (branche `fix/staging-patching`)

1. `infra/main/compliance.tf` : le scan passe de `rate(1 day)` à `cron(0 2 ? * SUN *)` (dimanche 02:00 UTC, hors heures d'usage) avec `apply_only_at_cron_interval = true` (pas d'exécution immédiate lors d'une modification de l'association).
2. `infra/main/variables.tf` : `instance_type` passe de `t3.micro` à `t3.small` (2 Gio).

Le contrôle n'est pas affaibli : le scan de conformité reste actif (hebdomadaire) et la fenêtre de maintenance d'installation (`cron(0 3 ? * SUN *)`) est inchangée.

## Application (2026-12-21)

- Le premier `terraform apply` a échoué pendant l'arrêt de l'instance (résolution DNS locale de `ec2.eu-north-1.amazonaws.com` impossible). L'instance est restée arrêtée en t3.micro.
- Un nouveau plan proposait alors un **remplacement** de l'instance (`associate_public_ip_address = false -> true`, car une instance arrêtée n'a pas d'IP publique). Ce plan a été rejeté.
- Fin manuelle de la séquence prévue par Terraform : `modify-instance-attribute` (t3.small) puis `start-instances`.
- Nouveau plan : 0 ajout, 4 modifications, 0 destruction (origine CloudFront vers le nouveau DNS public, association SSM, politiques IAM/S3 relues). Appliqué avec succès.

## Vérification

- Instance : `running`, `t3.small`, DNS public `ec2-13-60-204-192.eu-north-1.compute.amazonaws.com`, SSM `Online`.
- CloudFront `E35LMN8KO7GHHQ` : `Deployed`, origine = nouveau DNS public.
- Association `marketplace-staging-patch-scan` : `cron(0 2 ? * SUN *)`.
- Conteneurs backend, web, caddy, db : `Up (healthy)` ; charge 0,06 ; mémoire disponible 1,4 Gio.
- `https://dgycldtteiz6x.cloudfront.net/api/v1/health` → 200 ; `/index.html` → 200.
