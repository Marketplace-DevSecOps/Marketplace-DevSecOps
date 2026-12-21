# Code généré avec l'aide de l'IA : usage, risques et contrôles

Ce document répond à la section 7 du cahier des charges. Il décrit les outils d'IA utilisés, les risques propres au code produit avec eux, les règles de l'équipe, des cas concrets où un contrôle a détecté un défaut, et ce que chaque membre doit savoir expliquer.

## 1. Outils d'IA utilisés

| Outil | Usage | Trace dans le dépôt |
|---|---|---|
| Claude (via Kiro et des agents de codage) | Rédaction et correction de code, de tests, d'infrastructure Terraform et de documentation, sous la direction de Mohamed | Déclaré par l'équipe. Aucun marqueur dans l'historique git : non vérifiable par les commits. |
| OpenAI Codex | Rédaction assistée, notamment du rapport | Déclaré par l'équipe. Aucun marqueur dans l'historique git : non vérifiable par les commits. |
| GitHub Copilot (agent de codage) | Correctifs de vulnérabilités d'images de conteneurs | Les commits `5c6e0c8` (`web/Dockerfile`, correction des vulnérabilités de l'image web) et `cba2d53` (`mobile/Dockerfile`, mise à jour des paquets Alpine et retrait de npm de l'image) portent le trailer `Co-authored-by: copilot-swe-agent[bot]`. Les deux sont signés par erraguibiabdelilah. |
| Gemini (Google) | Fournisseur du module assistant en production de l'application, pas un outil de développement | `backend/src/modules/assistant/providers/gemini-provider.ts`. Le fournisseur local est `mock`. |
| Amazon Bedrock | Revue de sécurité consultative des pull requests | [ai-augmented-pipeline.md](ai-augmented-pipeline.md), `.github/workflows/ai-security-review.yml`. |

## 2. Risques du code généré par l'IA

| Risque | Manifestation possible | Contrôle associé |
|---|---|---|
| Fuite de secrets ou de données réelles vers un service tiers | Clé collée dans un prompt, extrait de base de données réel | Règles d'équipe (section 3), Gitleaks, Semgrep `p/secrets` |
| Dépendance inexistante ou compromise suggérée par le modèle | Nom de paquet inventé, version vulnérable | `npm audit`, Trivy, Dependabot, lockfiles |
| Code plausible mais incorrect | Cas limites oubliés : caractères de contrôle, erreurs partielles, codes HTTP | Tests obligatoires, ZAP sur l'API, revue humaine |
| Vulnérabilité de conception ou d'injection | Requête non paramétrée, droits IAM trop larges, conteneur root | SAST (Semgrep, SonarCloud), Checkov et Trivy sur l'IaC, revue humaine |
| Configuration valide en apparence mais refusée ou mal comportée à l'exécution | Champ Terraform erroné, capability retirée, pipeline qui masque un échec | Exécution réelle : `terraform apply`, déploiement en préproduction, test de fumée |
| Excès de confiance | Fusion sans comprendre le code | Revue humaine, section 5 du présent document |
| Revue IA présentée comme une validation | Commentaire IA pris pour une approbation | La revue IA est consultative et ne bloque ni n'approuve rien |

## 3. Règles de l'équipe

1. Aucun secret ni donnée réelle n'est transmis à un outil d'IA : ni clé, ni jeton, ni mot de passe, ni e-mail, ni adresse IP, ni identifiant de compte AWS. Les exemples utilisent des comptes fictifs.
2. Les clés (par exemple la clé Gemini) sont saisies dans une invite masquée et stockées directement dans AWS SSM Parameter Store. Elles ne passent ni par le dépôt, ni par un fichier de configuration versionné, ni par la conversation avec l'IA.
3. Toute dépendance proposée par une IA est vérifiée avant adoption : `npm audit`, Trivy sur les images, Dependabot pour le suivi.
4. Tout code assisté par IA est relu par un humain avant fusion. Les fusions vers `develop` et `staging` passent par une pull request.
5. Les tests sont obligatoires : un correctif de défaut s'accompagne d'un test qui le reproduit, quand le défaut est testable dans le dépôt.
6. Le code assisté par IA passe les mêmes contrôles que tout autre code : SAST (Semgrep, SonarCloud), analyse des dépendances (SCA), détection de secrets (Gitleaks), DAST (ZAP) et analyse de l'IaC.
7. La revue IA des pull requests est consultative. Elle ne remplace ni la relecture humaine, ni les contrôles bloquants.
8. Aucun contrôle n'est affaibli pour faire passer du code généré.

## 4. Cas où les contrôles ont détecté des défauts dans du code assisté par IA

Chaque hash a été vérifié avec `git show --stat`. Le contrôle ayant détecté le défaut est celui indiqué par le message ou le diff du commit. Quand le commit ne le précise pas, c'est écrit.

| Commit | Défaut | Détection et correction |
|---|---|---|
| `27bdc7d` | Les étapes de `deploy-aws.yml` utilisaient une commande `cmd \| tee` : le code de sortie de `tee` masquait l'échec du seuil Trivy, du déploiement ou du test de fumée. | Constaté sur l'exécution 50658520849 : un test de fumée en 504 laissait l'étape verte. Correctif : `defaults.run.shell: bash` (`bash -eo pipefail`). |
| `073f66c` | Les substituts UTF-16 isolés étaient acceptés dans le corps des messages, stockés en U+FFFD, ce qui cassait les relectures et l'accusé Socket.IO. | Validation Zod dans `messages.schemas.ts`, contrat OpenAPI et documentation mis à jour, tests unitaires et d'intégration ajoutés (REST et temps réel). |
| `f90234d` | Un caractère NUL dans le texte de recherche du catalogue provoquait une erreur 500. | Refus des caractères de contrôle dans `products.schemas.ts` et dans l'OpenAPI. Le commit ne contient pas de test dédié ; le contrôle détecteur n'y est pas précisé. |
| `5121a7a` | Un saut de page (form feed) dans `openapi.yaml` était rejeté par l'analyseur YAML de ZAP. | Caractère retiré et test `openapi.test.ts` qui interdit les caractères de contrôle. |
| `186f4c0` | Dans l'image `ci` du backend, les contrôles s'exécutaient en root. Le même commit fait aussi échouer le contrôle Semgrep sur les erreurs hors liste connue et épingle `actions/setup-node` par SHA. | `backend/dockerfile` crée l'utilisateur `ci` (UID 1001) et `USER ci`. Le titre du commit parle de contrôles non privilégiés et de diagnostics Semgrep ; la description « conteneur CI en root » ne couvre que la première moitié. |
| `5305f12` | La migration `product_images` n'était pas copiée dans l'image backend : les tests CI et l'image de migration n'avaient pas la table. | Ajout d'une ligne `COPY` dans `backend/dockerfile`. |
| `da3d08d` | Politique de cycle de vie ECR avec un champ invalide, refusée par ECR au premier `apply`. | Le champ `rulePriority` est utilisé dans `infra/main/ecr_oidc.tf`. Détecté à l'exécution du `terraform apply`, pas par un scanneur statique. |
| `12759b4` | Le rôle de déploiement refusait les jetons OIDC du dépôt, qui utilise le sujet immuable de GitHub (`repo:<propriétaire>@<id>/<dépôt>@<id>`). | Ajout du second sujet dans la condition `StringEquals`, toujours limité à la branche `staging`, sans joker. Variable `github_repository_immutable`. |
| `3f72486` | Sans `s3:ListBucket`, S3 répond 403 pour une clé absente : la confirmation d'un envoi renvoyait 500 au lieu de 400. | `media.s3.ts` traite 403 comme « introuvable » sur le HEAD ; test unitaire `media-s3-head.test.ts` (404, 403, 500). La permission `ListBucket` n'a pas été élargie. |
| `0d4e4cb` | Avec `cap_drop: ALL`, le binaire caddy (capability de fichier `cap_net_bind_service`) ne pouvait plus s'exécuter (`operation not permitted`). | `cap_add: [NET_BIND_SERVICE]` dans `infra/deploy/docker-compose.aws.yml`, `no-new-privileges` conservé. Une seule capability est ajoutée. |

Écarts avec la demande initiale : aucun hash ne désigne un autre commit. Seuls deux libellés étaient incomplets : `186f4c0` (voir ci-dessus) et `f90234d`, dont le contrôle détecteur n'est pas indiqué.

Aucun de ces commits ne porte de marqueur d'outil d'IA : l'attribution de ces défauts à du code assisté par IA est déclarée par l'équipe et ne peut pas être prouvée avec git.

## 5. Chaque membre doit pouvoir expliquer son code

Les membres sont issus de `git shortlog` et de `README.md`. Le responsable indiqué est celui du README ; les fichiers sont les points d'entrée à connaître. Chaque membre doit pouvoir répondre sans l'IA à la question « que fait ce fichier, pourquoi, comment est-il testé, quelle menace couvre-t-il ? ».

### Mohamed ELKHANFAF (API, PostgreSQL, autorisations, infrastructure)
Fiche : `docs/responsibilities/Khanfaf_ELKHANFAF.md`.
- [ ] `backend/src/contracts/openapi.yaml` : contrat unique et garde contre les caractères de contrôle.
- [ ] `backend/src/modules/messages/messages.schemas.ts` et `products/products.schemas.ts` : validation, substituts isolés, NUL.
- [ ] `backend/src/modules/media/media.s3.ts` : HEAD, 403 contre 404, pourquoi pas `ListBucket`.
- [ ] `backend/src/modules/realtime/` : Socket.IO, accusés, relectures.
- [ ] `backend/dockerfile` : étapes, utilisateur non root, migrations copiées.
- [ ] `infra/main/ecr_oidc.tf` : rôle OIDC, sujet immuable, politique de cycle de vie ECR.
- [ ] `infra/deploy/docker-compose.aws.yml` : capabilities, `no-new-privileges`, caddy.
- [ ] `.github/workflows/deploy-aws.yml` : `pipefail`, seuil Trivy, test de fumée.

### Abdelilah ERRAGUIBI (assistant IA et DevSecOps)
Fiche : `docs/responsibilities/Abdelillah_ERRAGUIBI.md`.
- [ ] `.github/workflows/ci.yml`, `cd.yaml`, `sast.yml`, `iac-security.yml`, `scheduled-security.yml` : chaque contrôle, son seuil, ce qui bloque.
- [ ] `sonar-project.properties` et `.gitleaks.toml` : périmètre et exclusions justifiées.
- [ ] `backend/src/modules/assistant/` : outils autorisés, quotas, validation de sortie, fournisseurs `mock` et Gemini.
- [ ] `web/Dockerfile` et `mobile/Dockerfile` : corrections issues de Copilot (`5c6e0c8`, `cba2d53`), à relire ligne par ligne.
- [ ] `.github/workflows/ai-security-review.yml` et `docs/devsecops/ai-augmented-pipeline.md` : OIDC, rôle `marketplace-ai-review`, caractère consultatif.

### Hanane ELFADIL (Web)
Fiche : `docs/responsibilities/Hannane_ELFADIL.md`.
- [ ] `web/src/services/api.ts` : appels REST, gestion des erreurs, aucune clé côté client.
- [ ] `web/src/services/realtime.ts` : connexion Socket.IO, reprise, historique (`messageHistory.ts`).
- [ ] Tests associés : `api.test.ts`, `realtime.test.ts`, `media.test.ts` (envoi d'images), `messageHistory.test.ts`.
- [ ] `docs/web/` : correspondance avec le contrat OpenAPI.

### Anas HALLOUMI (mobile et messagerie)
Fiche : `docs/responsibilities/Anas_HALLOUMI.md`, modèle de menaces `docs/anas/stride.md`.
- [ ] `mobile/src/services/http.ts`, `session.ts`, `sessionController.ts`, `sessionTransport.ts` : session et renouvellement de jeton.
- [ ] `mobile/src/services/secureStorage.ts` et `storageError.ts` : stockage local sécurisé.
- [ ] `mobile/src/services/realtime.ts`, `messages.ts`, `conversations.ts` : messagerie en temps réel.
- [ ] `mobile/src/schemas/` : validation côté client alignée sur le contrat.
- [ ] `docs/anas/revue-securite-mobile.md`, `docs/anas/stride.md` : menaces et mesures.

### Règle commune
Avant la soutenance, chaque membre ouvre ses fichiers, retrouve le test qui les couvre, et explique à voix haute un défaut de la section 4 qui touche son périmètre. Un membre qui ne peut pas expliquer une ligne la réécrit ou la retire.
