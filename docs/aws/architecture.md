# Architecture AWS

> **Statut honnête : tout ce qui suit est décrit par le code Terraform de `infra/` et par les workflows `.github/workflows/deploy-aws.yml` et `iac-security.yml`. Rien n'a encore été appliqué ni exécuté sur AWS.** Les preuves d'exécution sont à capturer (voir `security-controls-matrix.md`).

## 1. Principes

- Région principale `eu-north-1`. `us-east-1` sert uniquement au WAF de portée CLOUDFRONT et à son groupe de logs `aws-waf-logs-*` (alias de fournisseur `us_east_1`).
- Une SCP d'organisation, hors du contrôle de l'équipe, bloque GuardDuty, Security Hub, Inspector v2 et IAM Access Analyzer. Elles sont remplacées par des filtres de métriques CloudTrail, des alarmes et des règles EventBridge.
- Pas de NAT, pas de load balancer, pas de clé SSH, pas de port 22. Administration uniquement par SSM Session Manager.
- Aucun secret dans le dépôt ni dans `user_data`. L'identifiant de compte provient de `aws_caller_identity`.

## 2. Réseau et frontières de confiance

```mermaid
flowchart LR
    U["Internet<br/>(zone non fiable)"] -->|HTTPS, TLS 1.2+| CF

    subgraph EDGE["Frontière 1 : bord (global)"]
        WAF["WAFv2 CLOUDFRONT (us-east-1)<br/>règles gérées + limite de débit"]
        CF["CloudFront<br/>HSTS, nosniff, frame deny<br/>/api/* et /socket.io/* sans cache"]
        WAF -. "web_acl_id" .- CF
    end

    CF -->|"HTTP 80 (liste de préfixes<br/>CloudFront uniquement)"| SG

    subgraph REGION["Frontière 2 : eu-north-1, VPC dédié 10.20.0.0/16 (sous-réseau public, sans NAT)"]
        SG{{"Groupe de sécurité<br/>entrée : 80 depuis la liste de préfixes CloudFront<br/>sortie : 443 et 80"}}
        subgraph EC2["Instance EC2 t3.micro (AL2023, IMDSv2, EBS chiffré)"]
            CADDY["Caddy :80<br/>(seul port publié)"]
            API["Backend Node<br/>(non-root, lecture seule)"]
            DB[("PostgreSQL 16<br/>volume nommé, non publié")]
            CADDY -->|/api, /socket.io| API
            API --> DB
        end
        SG --> CADDY
    end

    subgraph PLANE["Plan de contrôle AWS (accès par rôle IAM, TLS)"]
        SSM["SSM Session Manager<br/>+ Parameter Store (SecureString)"]
        KMS["KMS clé gérée par le client<br/>rotation activée"]
        ECR["ECR privé<br/>tags immuables, scan à l'envoi"]
        CWL["CloudWatch Logs"]
    end

    EC2 -. "rôle d'instance (moindre privilège)" .-> SSM
    SSM --- KMS
    EC2 -. "pull image" .-> ECR
    EC2 -. "awslogs" .-> CWL
    ADM["Administrateur<br/>(IAM + MFA à activer)"] -->|"Session Manager, sans port entrant"| SSM
```

Compromis assumé : CloudFront atteint l'origine en HTTP sur le DNS public de l'instance (pas de certificat sur l'instance). La seule protection de l'origine est le groupe de sécurité limité à la liste de préfixes `com.amazonaws.global.cloudfront.origin-facing`. Cette liste est partagée par toutes les distributions CloudFront : une autre distribution pourrait donc joindre l'origine. Atténuation possible en production : en-tête secret d'origine vérifié par Caddy, ou VPC Origin.

## 3. CI/CD avec OIDC

```mermaid
flowchart TB
    DEV["Push sur la branche staging<br/>ou workflow_dispatch"] --> GH

    subgraph GH["GitHub Actions : deploy-aws.yml (permissions: id-token write, contents read)"]
        direction TB
        J1["Job build-scan<br/>build backend/dockerfile, Trivy (HIGH/CRITICAL bloquant), SBOM CycloneDX"]
        J2["Job deploy<br/>OIDC, push ECR par SHA, SSM SendCommand, smoke test, retour arrière automatique"]
        J3["Job dast<br/>ZAP API (OpenAPI, utilisateur authentifié) + scan actif sur l'URL de staging"]
        J1 --> J2 --> J3
    end

    J2 -->|"1. jeton OIDC (aud sts.amazonaws.com,<br/>sub repo:ORG/REPO:ref:refs/heads/staging)"| STS["AWS STS<br/>AssumeRoleWithWebIdentity"]
    STS -->|"2. identifiants temporaires"| ROLE["Rôle marketplace-deploy"]
    ROLE --> ECRP["ECR : push du dépôt backend uniquement"]
    ROLE --> SSMC["SSM SendCommand : 1 instance + 1 document"]
    ROLE --> INV["CloudFront : CreateInvalidation (1 distribution)"]
    ROLE --> EVI["S3 : PutObject sur le bucket de preuves"]
    SSMC --> INST["Instance EC2 : ECR login, pull, prisma migrate deploy, compose up, attente de santé"]
    J3 -->|"rapports ZAP, Trivy, SBOM"| EVI
    J2 -. "échec du smoke test" .-> RB["Retour à l'étiquette précédente"]
```

Points de sécurité :

- Aucune clé AWS stockée dans GitHub. Le rôle est assumé par jeton OIDC de courte durée. La condition de confiance exige l'audience `sts.amazonaws.com` et un `sub` exact pour la branche `staging` (les Environments GitHub ne sont pas disponibles sans droits d'administration). Évolution prévue : confiance par environnement.
- Les rôles du pipeline n'ont pas `kms:Decrypt` : ils ne lisent pas les secrets chiffrés.
- Terraform n'est pas appliqué par la CI : il est appliqué manuellement depuis le poste de l'administrateur.
- `iac-security.yml` (fmt, validate, tflint, Trivy config, Checkov) s'exécute sur les changements de `infra/**`.
- La signature cosign sans clé et l'attestation SBOM sont en « meilleur effort » dans `deploy-aws.yml` : leur succès est à constater à la première exécution.

## 4. Supervision et flux d'alertes

```mermaid
flowchart LR
    subgraph SRC["Sources"]
        API["API AWS<br/>(IAM, S3, KMS, EC2, CloudTrail)"]
        APP["Logs du backend (awslogs)<br/>401 et 429"]
        INSTM["Métriques EC2<br/>StatusCheckFailed, CPU"]
        VPC["VPC Flow Logs"]
        WAFL["Logs et métriques WAF / CloudFront<br/>(us-east-1)"]
        BILL["Coûts"]
    end

    API --> CT["CloudTrail<br/>(eu-north-1, validation des fichiers)"]
    CT --> S3A[("Bucket d'audit S3<br/>privé, chiffré, 30 jours")]
    CT --> CTL["CloudWatch Logs<br/>/marketplace/staging/cloudtrail"]
    CTL --> MF["11 filtres de métriques CIS"]
    MF --> AL["Alarmes CloudWatch"]
    APP --> MF2["Filtres 401 / 429"] --> AL
    INSTM --> AL
    API --> EB["Règles EventBridge<br/>(réseau, KMS, CloudTrail, S3, Config)"]
    CFG["AWS Config<br/>8 règles gérées"] --> EB
    AL --> SNS["SNS : marketplace-staging-alerts"]
    EB --> SNS
    SNS --> MAIL["E-mail (abonnement à confirmer à la main)"]
    BILL --> BUD["AWS Budgets 50 / 80 / 100 %"] --> MAIL
    VPC --> DASH["Tableau de bord CloudWatch"]
    WAFL --> DASH
    AL --> DASH
```

Limite : SNS est bloqué en `us-east-1`. Les métriques CloudFront et WAF n'ont donc pas d'alarme vers SNS ; elles sont visibles uniquement sur le tableau de bord (widgets en `us-east-1`).

## 5. Défense en profondeur

| Couche | Contrôle (code) | Menace réduite | Fichier |
|---|---|---|---|
| Bord | WAFv2 : IP reputation, Common, KnownBadInputs, limite de débit par IP (2000 / 5 min) | Injection, bots, force brute | `infra/main/waf.tf` |
| Bord | CloudFront : redirection HTTPS, en-têtes HSTS / nosniff / frame deny / referrer | Interception, clickjacking | `infra/main/cloudfront.tf` |
| Réseau | Groupe de sécurité : entrée 80 depuis la liste de préfixes CloudFront seulement, sortie 443 / 80, SG par défaut vidé | Accès direct à l'origine, mouvement latéral | `infra/main/network.tf` |
| Réseau | Pas de NAT, de load balancer, de SSH ; VPC Flow Logs (7 jours) | Surface d'attaque, absence de traçabilité réseau | `network.tf`, `monitoring.tf` |
| Hôte | IMDSv2 obligatoire, EBS gp3 chiffré, pas de clé SSH, accès par SSM | Vol d'identifiants via SSRF, accès distant | `infra/main/ec2.tf` |
| Hôte | Patch Manager : baseline AL2023, association de scan, fenêtre de maintenance | Vulnérabilités du système | `infra/main/compliance.tf` |
| Conteneur | Utilisateur non root, système de fichiers en lecture seule, un seul port publié, base non publiée | Évasion, exposition de la base | `infra/deploy/docker-compose.aws.yml` |
| Application | Garde de production du backend (`TRUST_PROXY`, CORS, JWT, quotas) | Usurpation d'IP, abus | `backend/src/infrastructure/config.ts` |
| Secrets | Secrets générés par Terraform, SecureString SSM, clé KMS gérée par le client avec rotation | Fuite de secrets, secrets faibles | `kms.tf`, `ssm_parameters.tf` |
| Identité | Rôle d'instance de moindre privilège ; rôle de déploiement OIDC lié à une branche ; politique de mots de passe IAM | Clés longues durée, élévation de privilèges | `iam_instance.tf`, `ecr_oidc.tf`, `compliance.tf` |
| Chaîne d'approvisionnement | Trivy bloquant, SBOM, ECR tags immuables et scan à l'envoi, cosign (meilleur effort), actions épinglées par SHA | Image ou dépendance compromise | `deploy-aws.yml`, `ecr_oidc.tf` |
| Détection | CloudTrail + 11 filtres CIS + alarmes ; EventBridge ; 8 règles Config ; alarmes 401 / 429, statut EC2, CPU | Compromission de compte, dérive de configuration | `audit.tf`, `config.tf`, `monitoring.tf` |
| Vérification continue | ZAP authentifié (API + actif), Trivy, Checkov, tflint à chaque changement | Régressions de sécurité | `deploy-aws.yml`, `iac-security.yml` |
| Coût et reprise | AWS Budgets, retour arrière automatique, bucket d'état chiffré et versionné | Dépassement de budget, mauvais déploiement | `monitoring.tf`, `deploy-aws.yml`, `infra/bootstrap` |

## 6. Flux des images produit (S3 privé + CloudFront OAC)
> **Statut honnête : configuré dans le code (`infra/main/media.tf`, `backend/src/`) et testé en local (tests backend avec un faux stockage en mémoire, tests web et mobile). Pas encore appliqué (`terraform apply`) ni déployé sur AWS : aucun octet n'a transité par le vrai bucket.**
```mermaid
sequenceDiagram
    autonumber
    participant B as Navigateur (vendeur)
    participant API as Backend (via CloudFront /api)
    participant S3 as S3 privé (marketplace-staging-media-...)
    participant CF as CloudFront /media/*
    participant V as Navigateur (visiteur)
    B->>API: POST /products/{id}/images/upload-url (JWT, quota 60/h)
    API-->>B: POST présigné (clé uploads/{productId}/{imageId}, Content-Type figé, 1..5 Mio, 300 s)
    B->>S3: POST multipart direct (sans identifiants, CORS limité à l'origine CloudFront)
    B->>API: POST /products/{id}/images/{imageId}/confirm
    API->>S3: lecture de uploads/... (rôle d'instance)
    Note over API: sharp : format réel jpeg/png/webp, 40 Mpx max, animés refusés,<br/>rotation auto, métadonnées retirées, redimensionnement 1600 px, WebP q80
    API->>S3: écriture de media/{productId}/{imageId}.webp, suppression de uploads/...
    API-->>B: image READY (url, largeur, hauteur)
    V->>CF: GET /media/{productId}/{imageId}.webp
    CF->>S3: requête signée SigV4 (OAC, SourceArn = la distribution)
    S3-->>V: image (cache CachingOptimized, en-têtes de sécurité)
```
Points de conception :
- Le bucket est privé (blocage d'accès public complet, ACL désactivées, refus du HTTP, SSE-S3). Seule la distribution CloudFront lit `media/*` (OAC). Le préfixe `uploads/` n'est lisible par personne côté public.
- Le navigateur ne téléverse jamais vers le backend : le backend ne reçoit que des métadonnées, puis relit l'objet brut lui-même pour le valider. Toute validation qui échoue au `confirm` répond 400 et supprime l'objet et la ligne `PENDING`.
- Le fichier brut n'est jamais servi : il vit dans `uploads/` (expiration à 1 jour). Seule la version ré-encodée sous `media/` est publique.
- Limite de 5 images par produit, comptée sous verrou de ligne. Les réservations `PENDING` de plus de 15 minutes sont purgées.
- Le DTO ne renvoie que des URL du même domaine que l'API (`<CloudFront>/media/...`). Le web et le mobile filtrent en plus les URL (même origine, chemin `/media/`).
- Compromis assumé : `http_put_response_hop_limit = 2` sur l'instance, pour que le conteneur du backend atteigne IMDSv2 (identifiants du rôle, donc signature des URL présignées et accès S3). Avec 1, le conteneur n'obtiendrait pas d'identifiants. IMDSv2 reste obligatoire (jeton de session), mais un SSRF dans le conteneur aurait accès aux identifiants du rôle. Atténuation : le rôle ne couvre que `uploads/*` (put, get, delete) et `media/*` (put, delete) du bucket média.

## 7. Limites connues

- Compte AWS : MFA racine et MFA de l'utilisateur IAM désactivés au moment de la rédaction ; à corriger avant `terraform apply` (`infra/scripts/preflight.ps1` le vérifie).
- Le journal CloudTrail est chiffré par SSE-S3 (pas par KMS client) pour limiter la complexité et le coût.
- Le trail est multi-région (créé dans `eu-north-1`) : les événements IAM, root et connexion console, émis en `us-east-1`, sont ainsi reçus et les alarmes CIS peuvent se déclencher. Les événements d'autres régions sont aussi journalisés, bien que la SCP bloque la plupart des services hors `eu-north-1`.
- Les secrets Terraform sont présents dans le fichier d'état : le bucket d'état doit rester privé, chiffré et versionné.
- Instance unique : pas de haute disponibilité.
