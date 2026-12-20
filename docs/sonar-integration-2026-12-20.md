# Sonar et intégration commune - 20 décembre 2026

Analyse observée : commit `3ebeb5a726ad26966a3dd643ad3f0ace7c66e339`, [CI réelle](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50650116427). Les tests backend, Web et mobiles, l'intégration commune sur PostgreSQL Linux, les constructions et les scans des trois images réussissent. La CI globale échoue sur Sonar : couverture du nouveau code 77,15 %, fiabilité C, sécurité E.

Ce constat remplace toute supposition de réussite de Sonar fondée sur la couverture locale Web. Le code applicatif et les services sont rassemblés ; la livraison reste conditionnée aux contrôles de sécurité.

## Corrections préparées et testées

| Constat de cette analyse | Correction dans le code | Preuve et limite |
|---|---|---|
| Six `typescript:S9383`, navigation Web dans Contacter, authentification et publication d'annonce | Les appels attendent leur résultat ; Contacter englobe aussi les redirections dans son traitement d'erreur | Build/typecheck et tests Web ; navigation réelle sur navigateur non exécutée |
| Deux `pythonsecurity:S8707`, chemins transmis au contrôle ZAP par ses arguments | Allowlist fixe et seuls rapports API/full explicitement sélectionnés ; rejet des liens symboliques et des sorties du dépôt | Huit tests Python hors ligne avec rapports fictifs ; aucun scan AWS lancé |
| `githubactions:S2612`, dossier ZAP en `0777` | Propriété attribuée à l'UID 1000 de ZAP et au groupe du runner, droits `0770` | YAML et source inspectés ; exécution du conteneur DAST non validée ici |
| Des définitions de tests sont comptées comme du code applicatif à couvrir | `sonar.coverage.exclusions` cible seulement `*.test.*`, `*.spec.*` et `test_*.py` | Ce sont des fichiers de tests ; ils restent analysés. Aucun fichier d'application, script opérationnel ou Terraform n'est ajouté aux exclusions d'analyse ou de couverture |

Le nouveau résultat Sonar doit être lu après analyse du commit de correction. Aucun problème n'a été marqué « sûr », aucune règle n'a été supprimée et le seuil de 80 % reste inchangé. Les propriétés `sonar.sources`/`sonar.tests` ignorées par la nouvelle interface de portée ne sont pas réintroduites.

Références : [portée des tests Sonar](https://docs.sonarsource.com/sonarqube-cloud/managing-your-projects/project-analysis/setting-analysis-scope/setting-initial-scope), [exclusions de couverture](https://docs.sonarsource.com/sonarqube-cloud/managing-your-projects/project-analysis/setting-analysis-scope/exclude-from-coverage-duplication), [UID du conteneur ZAP officiel](https://github.com/zaproxy/zaproxy/blob/main/docker/Dockerfile-stable).

## Six alertes AWS à transmettre à Mohamed et Abdelilah

| Fichier et règle | Constat de Sonar | Décision ou action restante |
|---|---|---|
| `infra/main/ec2.tf`, `terraform:S6329` | IP publique de l'instance, sévérité bloquante | L'architecture actuelle utilise cette origine derrière CloudFront. Décider de son exposition et fournir les preuves des contrôles réseau. Supprimer simplement l'IP casserait le lien avec l'origine ; aucune réécriture d'architecture ni exception Sonar n'a été imposée ici |
| `infra/main/audit.tf`, `terraform:S6327` | Topic SNS non chiffré | Revoir le chiffrement et les autorisations de publication CloudWatch/EventBridge ; le compromis actuel est décrit dans la documentation cloud |
| `infra/main/cloudfront.tf`, `terraform:S6258` | Journalisation d'accès CloudFront absente | Choisir et configurer une destination privée compatible avec les contraintes du compte, en limitant les données journalisées |
| `infra/main/compliance.tf`, `terraform:S6258` | Journalisation d'accès du bucket de preuves absente | Préparer une destination de logs privée et sa politique ; vérifier les livraisons après mise en place autorisée |
| `infra/bootstrap/main.tf`, `terraform:S6258` | Journalisation d'accès du bucket d'état absente | Décider de la destination indépendante de l'état et éviter une boucle de journalisation ; contrôler les accès et les coûts |
| `infra/main/monitoring.tf`, `terraform:S6413` | Rétention des flow logs de 7 jours | Arbitrer la durée selon les exigences de sécurité et le budget de démonstration, puis actualiser code et documentation ensemble |

Ces six éléments sont des constats à traiter ou à revoir avec des preuves, pas des faux positifs déclarés automatiquement. Les exceptions Trivy reçues de l'équipe ne valent pas décision Sonar. L'infrastructure n'a pas été appliquée sur AWS dans cette intervention : l'inspection Terraform ne prouve ni le filtrage déployé, ni la réception effective des logs/alertes.

Les accès de ce contexte permettent la publication GitHub, pas la revue administrative d'alertes dans SonarQube Cloud. La CD AWS reste bloquée tant que la CI du même commit de staging n'est pas réussie. Aucun changement de seuil, `continue-on-error`, exclusion d'infrastructure ou déploiement externe ne contourne ce blocage.
