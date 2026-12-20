# Modèle de menaces cloud (STRIDE)

**Statut honnête : modèle établi à partir du code de `infra/` et des workflows. Aucune mitigation n'a été exécutée ni validée sur AWS. Les risques résiduels sont des estimations de l'équipe, à revoir après le premier déploiement.**

Complète le modèle de menaces applicatif existant (voir `docs/`) pour la frontière cloud et le pipeline.

Échelle de risque résiduel : Faible, Moyen, Élevé. Propriétaires : **Infra** (administrateur AWS / Terraform), **CI** (workflows GitHub), **Backend** (équipe backend), **Équipe** (tous).

## 1. Périmètre et frontières

```mermaid
flowchart LR
    A["Attaquant / utilisateur<br/>Internet"] -->|F1| CF["CloudFront + WAF"]
    CF -->|F2 HTTP 80, liste de préfixes| EC2["Instance EC2<br/>Caddy, backend, PostgreSQL"]
    GH["GitHub Actions<br/>(dépôt, branche staging)"] -->|F3 OIDC| AWS["Compte AWS<br/>rôle marketplace-deploy"]
    AWS -->|F4 SSM SendCommand| EC2
    EC2 -->|F5 rôle d'instance| SEC["SSM Parameter Store + KMS"]
    GH -->|F6 images, dépendances| REG["GHCR / ECR / registres publics"]
    ADM["Administrateur"] -->|F7 clés IAM longue durée| AWS
```

| Frontière | Description |
|---|---|
| F1 | Internet vers CloudFront / WAF |
| F2 | CloudFront vers l'origine (HTTP, filtrage par groupe de sécurité) |
| F3 | GitHub vers AWS (jeton OIDC) |
| F4 | Plan de contrôle SSM vers l'instance |
| F5 | Instance vers secrets (SSM + KMS) |
| F6 | Chaîne d'approvisionnement (images, paquets, actions) |
| F7 | Poste de l'administrateur vers AWS |

## 2. STRIDE par composant

### 2.1 Confiance GitHub vers AWS (F3)

| Cat. | Menace | Mitigation (code) | Propriétaire | Résiduel |
|---|---|---|---|---|
| S | Un autre dépôt ou une autre branche usurpe le rôle de déploiement | Confiance OIDC : `aud = sts.amazonaws.com` et `sub` exact `repo:<org/dépôt>:ref:refs/heads/staging` (`ecr_oidc.tf`) | Infra | Moyen : toute personne pouvant pousser sur `staging` déclenche le déploiement ; pas de protection de branche ni d'Environment (droits d'admin absents) |
| T | Modification du workflow pour exfiltrer des droits | Permissions du jeton limitées (`id-token`, `contents: read`), actions épinglées par SHA, rôle à portée réduite | CI | Moyen : un auteur de PR malveillant sur `staging` reste un risque sans revue obligatoire |
| R | Déni d'une action de déploiement | CloudTrail enregistre `AssumeRoleWithWebIdentity` avec le `sub` | Infra | Faible |
| I | Fuite du jeton ou d'identifiants dans les logs | Aucun secret stocké ; identifiants temporaires ; utilisateur de test ZAP masqué et jamais affiché | CI | Faible |
| D | Épuisement des minutes CI ou blocage du déploiement | Groupe de concurrence ; `workflow_dispatch` manuel possible | CI | Faible |
| E | Le rôle de déploiement sert à élever ses droits | Pas de `iam:*`, pas de `kms:Decrypt`, ressources nommées ; filtre CIS sur les changements de politiques IAM | Infra | Faible |

### 2.2 CloudFront vers l'origine (F1, F2)

| Cat. | Menace | Mitigation | Propriétaire | Résiduel |
|---|---|---|---|---|
| S | Accès direct à l'instance en contournant le WAF | SG : entrée 80 depuis la liste de préfixes CloudFront uniquement | Infra | Moyen : la liste est partagée par toutes les distributions CloudFront ; pas d'en-tête secret d'origine |
| T | Altération du trafic entre CloudFront et l'origine | Aucune (HTTP en clair sur le réseau AWS) | Infra | Moyen : accepté pour le démonstrateur, TLS d'origine recommandé en production |
| R | Absence de traçabilité des requêtes | Logs WAF dans `aws-waf-logs-*`, logs du backend dans CloudWatch, VPC Flow Logs | Infra | Faible |
| I | Fuite de cookies ou d'en-têtes d'autorisation dans les logs WAF | Champs `authorization` et `cookie` masqués | Infra | Faible |
| D | Inondation de requêtes, force brute sur `/api/auth` | Règle de débit WAF (2000 / 5 min / IP), IP reputation, quotas du backend, alarmes 401 / 429 | Infra, Backend | Moyen : WAF seul ne bloque pas un DDoS distribué ; une seule instance |
| E | Injection (SQLi, XSS) vers le backend | Règles WAF Common et KnownBadInputs ; validation côté backend | Backend | Moyen : la règle `SizeRestrictions_BODY` est en mode comptage |

### 2.3 Instance EC2 (F4)

| Cat. | Menace | Mitigation | Propriétaire | Résiduel |
|---|---|---|---|---|
| S | Vol des identifiants du rôle d'instance via SSRF | IMDSv2 obligatoire ; rôle à portée réduite | Infra | Moyen : `hop_limit = 2` (nécessaire aux conteneurs) élargit l'accès au service de métadonnées |
| T | Modification de l'hôte ou de l'image en cours d'exécution | Conteneurs non root en lecture seule ; pas de SSH ; modifications par SSM tracées dans CloudTrail | Infra | Faible |
| R | Actions d'administration non attribuables | Session Manager et CloudTrail, utilisateur IAM nominatif | Infra | Moyen : l'utilisateur IAM unique « Mohamed » est partagé par l'équipe |
| I | Lecture de la base ou des logs | Base non publiée, volume EBS chiffré, secrets hors des images | Backend, Infra | Faible |
| D | Panne ou saturation de l'instance unique | Alarmes de statut et de CPU ; retour arrière automatique ; pas de haute disponibilité | Infra | Élevé : point de défaillance unique, accepté pour la démonstration |
| E | Évasion de conteneur vers l'hôte | Non root, lecture seule, mises à jour par Patch Manager | Infra | Moyen : les correctifs ne sont installés qu'en fenêtre de maintenance |

### 2.4 Secrets (F5, F7)

| Cat. | Menace | Mitigation | Propriétaire | Résiduel |
|---|---|---|---|---|
| S | Usage de clés IAM longue durée volées (utilisateur « Mohamed », AdministratorAccess) | Filtres CIS : connexion sans MFA, échecs de connexion, appels non autorisés ; politique de mots de passe | Infra | **Élevé tant que le MFA racine et utilisateur est désactivé et que les clés existent ; à corriger avant l'apply, clés supprimées au démantèlement** |
| T | Altération d'un secret dans SSM | Politique de clé KMS, alarme KMS, Config | Infra | Faible |
| R | Lecture de secrets non attribuée | CloudTrail enregistre `GetParameter` et `Decrypt` | Infra | Faible |
| I | Secrets présents dans l'état Terraform | Bucket d'état privé, chiffré, versionné, TLS seul | Infra | Moyen : quiconque lit l'état lit les secrets ; état à supprimer au démantèlement |
| D | Suppression ou désactivation de la clé KMS | Fenêtre de suppression, alarme CIS sur `DisableKey` / `ScheduleKeyDeletion`, règle EventBridge | Infra | Faible |
| E | Lecture des secrets par un rôle trop large | Rôle de déploiement sans `kms:Decrypt` ; rôle d'instance limité à son préfixe | Infra | Faible |

### 2.5 Chaîne d'approvisionnement (F6)

| Cat. | Menace | Mitigation | Propriétaire | Résiduel |
|---|---|---|---|---|
| S | Image ou action usurpée | Actions épinglées par SHA, ZAP épinglé par digest, cosign sans clé (meilleur effort) | CI | Moyen : l'instance ne vérifie pas la signature au déploiement |
| T | Altération d'une image après l'envoi | ECR tags immuables, déploiement par SHA | CI, Infra | Faible |
| R | Impossibilité de savoir ce qui a été déployé | SBOM CycloneDX, rapports sous `<git-sha>/` dans le bucket de preuves | CI | Faible |
| I | Secret poussé par erreur dans une image ou le dépôt | Gitleaks du pipeline existant (`ci.yml`), aucun secret dans `user_data` | Équipe | Faible |
| D | Registre indisponible au moment du déploiement | Retour arrière sur l'étiquette précédente (déjà présente localement) | CI | Faible |
| E | Dépendance ou image de base vulnérable | Trivy bloquant HIGH/CRITICAL, scan à l'envoi ECR, SCA du pipeline existant | CI | Moyen : fenêtre entre publication d'une CVE et le prochain build ; pas d'Inspector (SCP) |

### 2.6 Détection et audit

| Cat. | Menace | Mitigation | Propriétaire | Résiduel |
|---|---|---|---|---|
| T | Un attaquant arrête CloudTrail ou efface les journaux | Validation des fichiers de journal, alarme CIS et règle EventBridge sur la configuration de CloudTrail | Infra | Moyen : le bucket d'audit appartient au même compte ; pas de copie hors compte |
| R | Journaux insuffisants pour une enquête | CloudTrail 30 jours, CloudWatch 14 / 30 jours, Config | Infra | Moyen : rétention courte, choisie pour le coût |
| I | Lecture des journaux d'audit | Bucket privé, chiffré, TLS seul | Infra | Faible |
| D | Alertes non reçues | Abonnement SNS à confirmer à la main ; pas d'alarme SNS pour CloudFront/WAF (SNS bloqué en `us-east-1`) | Infra | Moyen : alertes WAF visibles seulement sur le tableau de bord |
| E | Détection de menaces absente | GuardDuty, Security Hub, Inspector et Access Analyzer bloqués par la SCP ; remplacés par des filtres CIS | Équipe | Moyen : détection par motifs connus seulement |

## 3. Risques prioritaires avant la démonstration

1. Activer le MFA sur le compte racine et sur l'utilisateur IAM, puis relancer `infra/scripts/preflight.ps1`.
2. Confirmer l'abonnement SNS, sinon aucune alerte n'arrive.
3. Décider d'un en-tête secret d'origine si le temps le permet (réduit le risque F2).
4. Exiger une revue de PR avant tout push sur `staging` (politique à recommander ; non imposable sans droits d'administration).
5. Supprimer les clés IAM et l'état Terraform au démantèlement.

## 4. Hypothèses

- Compte de démonstration à durée limitée (jusqu'au 2026-12-24) : la haute disponibilité et la rétention longue sont hors périmètre.
- Les données sont fictives. Aucun paiement réel n'est traité.
