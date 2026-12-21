# Interventions humaines — nouveau, 21 décembre 2026

- Surveillance, Mohamed. Après revue du plan, demander une autorisation explicite avant application. Dans eu-north-1, capturer l’historique de marketplace-staging-cis-unauthorized-api-calls, le tableau marketplace-staging-overview, la conformité des huit règles Config et le détail CloudTrail anonymisé. Comparer deux fenêtres de 36 h sans provoquer d’alarme.

## SonarCloud et CI — Abdelilah

Dans SonarCloud, ouvrir le projet, vérifier les sept alertes signalées dans Issues sur la révision courante et leurs contrôles compensatoires. Ces propositions ne constituent aucune acceptation. Si le responsable du risque approuve, sélectionner individuellement Accepted et coller le texte correspondant. Sinon conserver l’alerte et budgéter la correction. Ne pas modifier le seuil. Dans Administration, vérifier la liaison GitHub et activer l’analyse des PR, puis joindre le résultat sur une PR. Aucun nouveau coût ni changement d’architecture autorisé.

| Emplacement signalé | Texte de décision proposé pour staging uniquement |
|---|---|
| infra/main/ec2.tf:18 | Origine publique nécessaire au chemin CloudFront retenu. Entrée limitée à la liste de préfixes CloudFront, administration via SSM sans SSH. Risque résiduel lié aux autres distributions. Réévaluer une origine privée avant production. |
| infra/main/media.tf:10 | Objets privés servis via OAC. La journalisation des accès S3 ajouterait du stockage. Les lectures objet ne sont pas intégralement tracées. Réexaminer avant traitement de données réelles. |
| infra/main/compliance.tf:17 | Compartiment de preuves privé, accès public bloqué. Stockage des journaux d’accès différé pour limiter le coût. Les consultations individuelles restent moins traçables. Réviser avant extension des lecteurs. |
| infra/bootstrap/main.tf:22 | État Terraform privé et versionné. Destination de journaux supplémentaire différée pour raisons budgétaires. Risque résiduel sur la traçabilité des lectures d’état. Réévaluer avant ouverture des droits. |
| infra/main/cloudfront.tf:48 | Les journaux de requêtes CDN ajouteraient du stockage. Les contrôles WAF et les journaux applicatifs ne couvrent pas tous les accès servis en cache. Réexaminer avant production. |
| infra/main/monitoring.tf:85 | Les flux VPC sont conservés sept jours pour limiter le stockage de staging. CloudTrail conserve les événements de gestion trente jours dans CloudWatch, sans remplacer les flux. Les investigations réseau tardives sont limitées. |
| infra/main/audit.tf:13 | Les notifications SNS ne doivent contenir aucun secret. Le chiffrement exige une clé compatible avec les publications CloudWatch et EventBridge et des droits adaptés. Reporter ce coût et tester les deux producteurs avant activation. |

Les coûts et autorisations empêchent une correction sûre sans arbitrage. Consulter aussi infra/.trivyignore.yaml. Pour les avertissements Semgrep, épingler les actions de ci.yml et cd.yaml par SHA après revue et contrôler que workflow_run refuse toute source non fiable avant checkout. Ces deux fichiers sont réservés à Abdelilah.

## Surveillance et DAST — Mohamed

1. Le plan distant du 21/12 avec adresse SNS existante donne 0 création, 4 mises à jour, 0 suppression. Outre le filtre, CloudFront, la politique du rôle de déploiement et celle du compartiment média changeraient. Ne pas appliquer ce plan. Revoir la dérive et les valeurs inconnues, puis depuis la racine avec le backend S3 initialisé, exécuter `terraform -chdir=infra/main plan -var=alert_email=<owner email> -out=tier1.tfplan` en remplaçant le paramètre. Protéger le fichier local et obtenir l’accord avant toute application.
2. Après fusion revue dans develop, lancer `gh workflow run scheduled-security.yml --ref develop` puis observer le cron de 04:17 UTC via `gh run list -w scheduled-security.yml -L 5`. Archiver séparément les deux URL et les trois conclusions. Vérifier sur un dépôt isolé que deux échecs de même type réutilisent le ticket. Ne pas provoquer d’alarme AWS.
3. Prochaine promotion autorisée en staging, suivre [le triage](evidence/dast/triage.md), corréler les réponses HTML avec WAF et origine, comparer les 4 alertes proxy, confirmer les 200 protégés et l’absence d’appel assistant par ZAP. Vérifier la compatibilité du client puis actualiser l’image ZAP après essai. Aucun changement de liste d’exceptions sans preuve.
4. CD, obtenir l’accord explicite du propriétaire avant [l’exercice de retour arrière](evidence/cd/README.md). Conserver les tags, les journaux et la santé finale.

## Revue de code — Anas ou Abdelilah

Dans Settings → Rules → Rulesets créer une règle active ciblant develop et staging sans exemption. Exiger une PR, au moins une approbation indépendante, la révocation des avis périmés et une approbation du dernier changement par une autre personne. Interdire push direct, suppression et force push. Imposer la mise à jour avant fusion. Dans les contrôles requis, sélectionner les contextes GitHub Actions réellement remontés par la PR, dont :

- Backend types, tests and coverage, Web tests and coverage, Mobile types, tests and coverage, Shared Web-mobile-backend protocol integration, Offline operational scripts and coverage.
- Secret scanning, SCA - backend, SCA - web, SCA - mobile, SAST and SonarQube analysis, Build applications and release image et les trois Container security scan.
- Semgrep ERROR et ESLint backend et web.
- Shared infrastructure security checks / Terraform fmt, validate, tflint (main) et (bootstrap), Shared infrastructure security checks / Trivy config scan. Employer les contextes réutilisables de la CI qui tournent même hors infra.

Tester avec une PR sans approbation puis une modification après approbation. Conserver la capture des refus et la revue effective. Après autorisation de nouvelles branches par le propriétaire, découper par cherry-pick depuis develop en trois PR indépendantes. Hanane relit b12a63b (Web et STRIDE), Abdelilah relit c36568d, 288fa3d, 6ff5b98 et 186f4c0 (CI et images), Anas relit efc8145 et la documentation de preuve. Résoudre les conflits du journal cumulatif en conservant chaque entrée, reporter les correctifs ultérieurs avec leur lot et relancer les contrôles sur chaque PR. Ne jamais intégrer demo/sast-block.

## Collaboration — responsables de composant

La revue automatique a refusé la création publique de quatre tickets contenant des détails de sécurité et des assignations. Aucun ticket créé ni clôturé. Avant publication, obtenir une autorisation explicite pour le contenu et les destinataires, privilégier un suivi privé des informations sensibles. Rechercher les doublons avec `gh issue list --state all`, puis créer uniquement les éléments encore ouverts, étiquette security, avec les critères ci-dessus. Les brouillons restent locaux.
