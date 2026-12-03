# CI — état au 3 décembre 2026

Ce correctif traite les échecs constatés au commit fed7a7f : variables Compose absentes, workflow CD vide, référence d’image Trivy incorrecte et configuration SonarQube incomplète. Les applications et leurs contrats métier ne changent pas.

## Contrôles exécutés par le workflow

| Job | Travail |
|---|---|
| build-test-security | Préparation de la configuration locale fictive du runner, validation Compose, construction de l’image, démarrage des bases isolées, migrations de test, types et tests backend, puis scan Trivy. |
| mobile | Node 24, installation selon le lockfile npm sans scripts natifs, types, tests Jest et export Web Expo en mode réel ; installation Web verrouillée, build TypeScript/Vite, tests avec couverture et audit npm. |
| sonarqube | Analyse et quality gate uniquement lorsque le service externe optionnel est configuré. Sinon, avertissement explicite et mention NOT RUN dans le résumé. |

Les événements push et pull_request ciblent develop, staging et production. workflow_dispatch permet une relance manuelle. Les permissions sont limitées à contents:read et les identifiants du checkout ne sont pas conservés. Les exécutions obsolètes sur la même branche sont annulées.

Mise à jour du 3 décembre : le job existant vérifie maintenant aussi le build Web et ses dépendances (`npm run security:audit`, seuil `moderate`). Une pull request vers `develop` déclenche ces étapes ; leur réussite GitHub n'est acquise qu'après exécution du workflow.

## Configuration Compose

Sur le runner éphémère, avant toute commande Docker :

~~~sh
cp backend/.env.example .env
cp backend/.env.example backend/.env
docker compose config --quiet
~~~

Le .env racine fournit les variables d’interpolation PostgreSQL. backend/.env satisfait le env_file existant. Ces deux fichiers utilisent exclusivement les exemples locaux publics et ne sont ni commités, ni publiés en artefacts. Le contexte Docker exclut les fichiers .env, dépendances locales, caches de compilation et client Prisma généré sur le poste ; le client est généré dans l’image Linux.

Les deux bases sont propres au runner et attendues avec --wait. Le script npm run test:db refuse une base de test absente ou identique à la base principale avant de réappliquer les migrations. Il ne faut jamais exécuter ce script contre une base contenant des données à conserver. La CI définit NODE_ENV=test pour ces commandes.

Le nom de projet Compose marketplace est fixé dans le job. Compose utilise la cible `ci`, qui conserve npm, Prisma CLI et les dépendances de développement pour les tests. Une cible `runtime` est ensuite construite sans npm ni les dépendances de développement, et s'exécute avec l'utilisateur non privilégié `node` ; Trivy scanne cette image de production sous le nom local `marketplace-backend:release` et conserve `exit-code:1` pour `HIGH,CRITICAL`, sans `continue-on-error` ni exclusion générale des vulnérabilités. Son rapport est publié même en cas de résultat bloquant. L’absence de rapport produit un avertissement et ne transforme pas l’étape de scan en réussite.

Le nettoyage always supprime les conteneurs et volumes du projet isolé du runner, puis les deux fichiers d’environnement temporaires.

## SonarQube optionnel

SonarQube est optionnel dans docs/responsibilities/Abdelillah_ERRAGUIBI.md. Les autres contrôles restent obligatoires. Pour activer l’analyse, configurer dans les paramètres GitHub Actions du dépôt :

| Paramètre | Emplacement |
|---|---|
| SONAR_TOKEN | Secret Actions, jeton autorisé pour le projet Sonar réel. |
| SONAR_HOST_URL | Secret Actions, URL du service Sonar joignable depuis le runner. |
| SONAR_PROJECT_KEY | Variable Actions, clé exacte du projet Sonar. |
| SONAR_ORGANIZATION | Variable Actions si le service SonarQube Cloud l’exige. |

Aucun compte ni projet Sonar n’est créé automatiquement. Si les trois paramètres requis sont absents, le workflow signale que l’analyse n’a pas été exécutée. Si la configuration est partielle ou les identifiants publics mal formés, le job échoue avec un diagnostic explicite. Lorsqu’elle est configurée, l’analyse et son quality gate sont bloquants.

sonar-project.properties déclare les sources et tests réellement présents. Le client Prisma généré et les tests mobiles sont exclus des sources pour éviter un double classement. Aucun rapport de couverture absent n’est annoncé. Les secrets ne sont injectés que dans les étapes Sonar et ne sont pas accessibles aux étapes de tests des applications.

## Livraison continue

Le workflow `.github/workflows/cd.yaml` se déclenche après une CI réussie sur `staging` ou `production`. Il vérifie que la révision testée provient bien du dépôt, reconstruit l'image backend depuis cette révision, exécute le DAST OWASP ZAP décrit ci-dessous, puis publie l'image dans GitHub Container Registry.

Chaque livraison reçoit :

- un tag de révision correspondant au SHA complet du commit ;
- un tag d'environnement (`staging` ou `production`) pour la consommation par une cible de déploiement ;
- une référence de digest OCI résolue après publication, à privilégier pour un déploiement réellement immuable.

Le workflow n'invente pas de serveur ou de cluster et ne se connecte pas à une infrastructure non déclarée. La dernière étape est donc une livraison vers GHCR, pas un déploiement prétendument effectué. Pour activer le déploiement réel, il faudra encore choisir la cible, créer les environnements GitHub protégés et fournir des identifiants limités ; le service devra ensuite déployer le tag SHA, appliquer les migrations avec le rôle prévu par `docs/backend/db-roles.md`, exécuter `/api/v1/health`, puis conserver la version précédente pour un retour arrière.

### DAST dans la CD

Le workflow démarre avant publication un PostgreSQL et l'image backend dans un réseau Docker temporaire. Il applique les migrations, vérifie `/api/v1/health`, puis lance le baseline passif OWASP ZAP sur `http://marketplace-dast-api:3000/api/v1/`. Les alertes ZAP de niveau `FAIL` bloquent la publication ; les alertes `WARN` sont conservées dans les rapports pour revue. Les rapports HTML, JSON et Markdown ainsi que les logs des conteneurs sont publiés comme artefacts, puis l'environnement est toujours supprimé. Cette première intégration est non authentifiée et passive ; un scan actif ou authentifié devra utiliser un compte de test dédié et un périmètre explicitement autorisé.

Trivy reste dans la CI comme contrôle de vulnérabilités de l'image et des dépendances. Il n'est pas répété dans la CD : le DAST couvre ici le comportement HTTP de l'application en fonctionnement.

## Vérifications locales

- Génération du client Prisma 7.10.1 : réussie.
- Contrôle des types et compilation backend : réussis.
- Backend : 14 fichiers de tests, 99 tests réussis, hors validation de migrations PostgreSQL réelle.
- Docker Compose : configuration complète validée à partir de copies isolées des exemples, sans modifier les fichiers .env du poste.
- actionlint 1.7.12 : workflow valide ; binaire officiel vérifié par SHA-256. ShellCheck et Pyflakes ne sont pas utilisés dans ce contrôle local.
- Mobile : types, 57 tests sur 6 suites et export Web de 902 modules réussis avec les variables du job CI.
- Web : build de production réussi, 16 tests dans 4 fichiers et audit npm à zéro vulnérabilité au seuil `moderate` ; résultats locaux, distincts d'un run GitHub.

Le moteur Docker local reste inaccessible après la commande de démarrage de Docker Desktop. La construction Linux, les migrations contre PostgreSQL et Trivy ne sont donc pas déclarés exécutés ici. SonarQube nécessite son service réel configuré. La validation finale de ces étapes doit provenir du run GitHub Actions du commit publié.

## Sources officielles

- Interpolation Compose : https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/
- Image construite par Compose : https://docs.docker.com/reference/cli/docker/compose/build/
- Attente des services : https://docs.docker.com/reference/cli/docker/compose/up/
- Trivy Action : https://github.com/aquasecurity/trivy-action
- SonarQube Action : https://github.com/SonarSource/sonarqube-scan-action
- actionlint : https://github.com/rhysd/actionlint
