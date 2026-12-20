# Politiques de sécurité (AWS et pipeline)

Pratique couverte : Security Policies (Tier 2). Ces politiques décrivent les règles de l'équipe et ce que le code Terraform impose déjà. **Statut honnête : les contrôles techniques cités sont configurés dans `infra/` mais n'ont pas encore été appliqués sur AWS. Les règles d'organisation (revue de PR, MFA) dépendent de l'équipe et ne sont pas encore imposées techniquement.**

Portée : compte AWS de démonstration, dépôt GitHub, jusqu'à la soutenance du 2026-12-24.

## 1. Politique d'accès (IAM)

- Moindre privilège. Le rôle de déploiement `marketplace-deploy` est limité à : ECR sur un seul dépôt, `ssm:SendCommand` sur une instance et un document, lecture des paramètres de déploiement, écriture dans le bucket de preuves, invalidation d'une distribution.
- Aucune clé longue en CI : GitHub OIDC avec `aud` = `sts.amazonaws.com` et `sub` exact `repo:<propriétaire>/<dépôt>:ref:refs/heads/staging`. Évolution : confiance par environnement GitHub quand un administrateur du dépôt pourra en créer.
- Instance : pas de SSH, pas de port 22, pas de clé. Administration uniquement par SSM Session Manager. IMDSv2 obligatoire.
- MFA obligatoire pour le compte root et pour l'utilisateur IAM `Mohamed` (état de départ : désactivé, à corriger avant l'`apply`, vérifié par `infra/scripts/preflight.ps1`). Alarmes CIS sur l'usage root et les connexions sans MFA.
- Politique de mots de passe IAM appliquée par Terraform (`aws_iam_account_password_policy`).
- L'utilisateur `Mohamed` a `AdministratorAccess` : accepté pour la durée du projet, retiré au démantèlement avec suppression des clés.
- Revue des droits : avant chaque `apply`, relire le `terraform plan` ; toute modification IAM déclenche l'alarme `cis-iam-policy-changes`.

## 2. Politique de gestion des secrets

- Aucun secret dans le dépôt, les fichiers Terraform versionnés, `user_data` ou les logs. Gitleaks (CI existante) bloque les fuites.
- Secrets d'exécution (`JWT_ACCESS_SECRET`, mots de passe PostgreSQL) : générés par `random_password`, stockés en SecureString SSM chiffré par une clé KMS client (rotation annuelle activée), lus par l'instance via son rôle au moment du déploiement.
- Risque assumé : l'état Terraform contient ces valeurs. Le bucket d'état est privé, chiffré, versionné, TLS seul. Ne jamais copier l'état hors de ce bucket.
- Clé `GEMINI_API_KEY` : jamais créée par Terraform, saisie par l'utilisateur avec `aws ssm put-parameter --type SecureString`. Sans elle, l'application passe en mode `mock`.
- Rotation : JWT et mots de passe selon le runbook d'incident (section 4.3) ; immédiate en cas de fuite ou de départ d'un membre. Les clés d'accès IAM locales sont à rotation immédiate si elles apparaissent dans un dépôt, un journal ou une capture.
- Secrets de test (DAST) : identifiants fictifs générés par exécution, masqués dans les logs, jamais affichés.

## 3. Politique de correctifs (patch management)

| Élément | Règle | Mise en œuvre |
|---|---|---|
| Système de l'instance | AMI Amazon Linux 2023 récente à la création ; correctifs d'après la baseline SSM | Baseline `$NAME-al2023`, association de scan quotidienne, fenêtre de maintenance d'installation le dimanche à 03:00 UTC |
| Images de conteneurs | Aucune image avec vulnérabilité HIGH/CRITICAL corrigeable en production | Trivy bloquant dans `deploy-aws.yml` ; scan à l'envoi d'ECR ; tags immuables |
| Dépendances applicatives | Alertes traitées avant la fusion | Pipeline existant (SCA, `ci.yml`) |
| Infrastructure | Plan relu avant chaque `apply` ; versions du fournisseur épinglées par `.terraform.lock.hcl` | `iac-security.yml` (fmt, validate, tflint, Trivy config, Checkov) |
| Délais cibles | Critique : 48 h. Élevé : 7 jours. Moyen : au prochain lot. | Suivi dans les issues GitHub |

Pour un correctif d'urgence, reconstruire l'instance (`terraform apply -replace=aws_instance.app`) est plus sûr que d'intervenir à la main.

## 4. Politique de journalisation et de rétention

| Journal | Contenu | Destination | Rétention |
|---|---|---|---|
| CloudTrail | Événements de gestion, validation d'intégrité | Bucket d'audit privé chiffré et CloudWatch Logs | Bucket 30 jours, CloudWatch 30 jours |
| Applicatif | Logs JSON du backend (pino-http), 401, 429 | `/marketplace/staging/app` | 14 jours |
| VPC Flow Logs | Trafic réseau accepté et refusé | `/marketplace/staging/vpc-flow` | 7 jours |
| WAF | Requêtes évaluées et bloquées | `aws-waf-logs-$NAME` (us-east-1) | 14 jours |
| Preuves du pipeline | Rapports Trivy, ZAP, SBOM sous `<git-sha>/` | Bucket de preuves versionné | Jusqu'au démantèlement |

- Les journaux ne contiennent ni mot de passe, ni jeton, ni secret ; les données personnelles restent minimales.
- Accès en lecture réservé à l'équipe d'administration ; les buckets sont privés (blocage de l'accès public, politique TLS seul).
- Rétention volontairement courte pour limiter le coût. En production : 90 jours minimum pour CloudTrail, un an en archive.
- Avant le démantèlement, exporter les preuves (voir le runbook d'incident, section 5).

## 5. Politique de gestion des changements

- Branches : développement sur `develop`, déploiement sur `staging`. Seule la branche `staging` peut assumer le rôle de déploiement (condition `sub`).
- Un commit par tâche, message conventionnel (`feat:`, `fix:`, `docs:`, `chore:`), jamais de push forcé.
- Infrastructure : modification uniquement par Terraform ; aucune retouche manuelle dans la console. Le `terraform plan` est lu par un second membre avant l'`apply`. Le workflow `iac-security.yml` s'exécute sur toute modification de `infra/**`.
- **Recommandation (non imposée)** : activer la protection de branche avec **au moins une approbation de PR obligatoire**, les contrôles CI requis et l'interdiction du push direct sur `develop` et `staging`. Cela exige les droits d'administrateur du dépôt, que le compte de travail n'a pas : à demander au propriétaire du dépôt. Tant que ce n'est pas fait, la revue est une règle de bonne conduite et non un contrôle technique.
- Déploiement : par le workflow uniquement, avec smoke test et retour arrière automatique. Les migrations de base restent compatibles avec la version précédente.
- Fichiers appartenant à d'autres membres (`ci.yml`, `cd.yaml`, `backend/dockerfile`, `docker-compose.yml`, `sonar-project.properties`, `.gitleaks.toml`) : modification seulement avec l'accord du propriétaire.

## 6. Politique de revue du code assisté par IA

Le projet utilise des assistants IA pour produire du code et de la documentation. Règles :

1. Le code produit par une IA est traité comme du code d'un contributeur externe : il n'est jamais fusionné sans relecture humaine.
2. Le relecteur humain vérifie : permissions IAM, entrées utilisateur, gestion des secrets, dépendances ajoutées (existence réelle du paquet, version, licence) et absence de service ou de région non autorisés.
3. Les contrôles automatiques s'appliquent sans exception : Gitleaks, SAST, SCA, Trivy, tests, et pour l'infrastructure `terraform validate`, tflint, Trivy config, Checkov.
4. Aucun secret, identifiant de compte ni donnée réelle n'est collé dans une invite envoyée à un service d'IA.
5. Ne pas affirmer qu'un contrôle fonctionne sans preuve : une configuration écrite par une IA est « configurée » tant qu'elle n'a pas été exécutée et validée.
6. L'usage d'une IA est signalé dans la description de la PR ou le message de commit quand la contribution est substantielle.
7. Les sorties de sécurité d'une IA (par exemple une revue) complètent les contrôles outillés et ne les remplacent pas.

## 7. Revue et application des politiques

- Responsable : Mohamed (compte AWS) ; chaque membre applique les règles dans son périmètre.
- Révision : à la fin de chaque sprint, et après tout incident (action corrective du post-mortem).
- Écarts : tout écart est noté dans le post-mortem ou dans `.agents/tasks/aws-decisions.md` avec sa justification.

## 8. Correspondance avec les contrôles

| Politique | Contrôles dans `docs/aws/security-controls-matrix.md` |
|---|---|
| Accès | 3, 4, 5, 7, 23 |
| Secrets | 3, 6 |
| Correctifs | 2, 18, 19 |
| Journalisation | 11, 12, 15, 17 |
| Changements | 1, 2, 20 |
