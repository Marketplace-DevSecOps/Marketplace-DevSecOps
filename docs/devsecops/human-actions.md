# Interventions humaines — nouveau, 21 décembre 2026

- Surveillance, Mohamed. Après revue du plan, demander une autorisation explicite avant application. Dans eu-north-1, capturer l’historique de marketplace-staging-cis-unauthorized-api-calls, le tableau marketplace-staging-overview, la conformité des huit règles Config et le détail CloudTrail anonymisé. Comparer deux fenêtres de 36 h sans provoquer d’alarme.

## SonarCloud et CI — Abdelilah

Dans SonarCloud, ouvrir le projet, vérifier les sept alertes signalées dans Issues sur la révision courante et leurs contrôles compensatoires. Ces propositions ne constituent aucune acceptation. Si le responsable du risque approuve, sélectionner individuellement Accepted et coller le texte correspondant. Sinon conserver l’alerte et budgéter la correction. Ne pas modifier le seuil. Dans Administration, vérifier la liaison GitHub et activer l’analyse des PR. La condition actuelle de ci.yml limite le scan aux push sur la branche par défaut. Abdelilah doit adapter cette intégration dans une PR séparée en protégeant les secrets des contributions non fiables, puis joindre la preuve de Quality Gate sur PR. Aucun nouveau coût ni changement d’architecture autorisé.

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

Tester avec une PR sans approbation puis une modification après approbation. Conserver la capture des refus et la revue effective.

## Ordre de reprise — phase A du 21/12

1. Abdelilah, relire [la PR #44](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/44), notamment backend/dockerfile (UID 1001, migrations et couverture), statuer sur les résultats des contrôles, puis approuver si conforme. Vérifier les règles de revue des deux branches et le suivi Sonar. La demande de PR unique remplace le découpage initial.
2. Mohamed, confronter indépendamment les onze entrées au [Tableau 7 p. 14](https://link.springer.com/content/pdf/10.1007/s10207-024-00914-z.pdf#page=14) et consigner la confirmation dans #39. La vérification documentaire antérieure reste acquise.
3. Mohamed, fusionner #44 seulement après approbation et réussite des contrôles obligatoires. Ensuite lancer la validation quotidienne sur develop et ouvrir la PR de promotion avec `gh pr create --base staging --head develop --reviewer erraguibiabdelilah --title "Promotion Tier 1 vers staging" --body "Contrôles CI et validation DAST après revue. Refs #37"`. Seul Mohamed ou un mainteneur autorisé peut fusionner après approbation. Aucun push direct.
4. Consultez [le plan détaillé](evidence/monitoring/plan-phase-a.md). La politique S3 est hors périmètre et les nouveaux contenus IAM et S3 sont indéterminés. Ne pas appliquer le plan sauvegardé. Réconcilier les écarts, regénérer un plan et réexaminer le périmètre avant toute décision.
5. Maintenir [#43](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/pull/43) en brouillon, sans intégration cette nuit. Consulter la [procédure de récupération](evidence/cd/README.md). Après la soutenance uniquement, Mohamed pourra supprimer la branche de démonstration SAST par `git push origin --delete demo/sast-block` après conservation des preuves. Ne jamais la fusionner.
6. Suivre les [huit tickets](evidence/collaboration/README.md), y compris la décision mobile d’Anas et le rapprochement du registre Web par Hanane. Les fermer uniquement sur preuve.

- [2026-12-21] Staging : la racine / de CloudFront r�pond 404 (seul /index.html r�pond 200). V�rifier le default root object / la route Caddy. Contournement ZAP appliqu� dans .github/zap/baseline.yaml. Fusionner la branche puis relancer scheduled-security.yml pour valider.

## Protection des branches — état constaté et réglages à activer (Abdelilah)

Constat du 21/12/2026 par lecture seule (`gh api GET`) : `develop` et `staging` ne sont pas protégées (`protected: false`, la route `branches/<branche>/protection` répond 404, aucun ruleset de dépôt). Un push direct et une fusion sans approbation y sont donc possibles. Seul un administrateur du dépôt peut corriger cela ; rien n'a été modifié.

Réglages à appliquer dans Settings → Rules → Rulesets → New branch ruleset (Enforcement : Active, aucun contournement) ciblant `develop` et `staging` :
1. Require a pull request before merging, avec Required approvals = 1. L'approbation doit venir d'une personne autre que l'auteur : activer « Require approval of the most recent reviewable push ».
2. Dismiss stale pull request approvals when new commits are pushed.
3. Require status checks to pass, avec « Require branches to be up to date before merging » et les contrôles `CI`, `SAST` et `IaC Security` (sélectionner les contextes réellement remontés par une PR, voir la liste détaillée de la section « Revue de code »).
4. Block force pushes et Restrict deletions.
5. Pas de push direct : la règle de PR obligatoire l'interdit, ne pas ajouter de contournement pour les administrateurs.

Vérification : ouvrir une PR de test sans approbation (fusion refusée), approuver puis pousser un commit (approbation révoquée), tenter un push direct (refusé). Conserver les captures, puis relire l'état avec `gh api repos/Marketplace-DevSecOps/Marketplace-DevSecOps/rulesets`.
## SonarCloud sur la PR #48 : couverture du nouveau code à 0 % (Abdelilah)
La porte qualité SonarCloud échoue uniquement sur la couverture : les fichiers `.github/ai/review-lib.mjs` et `.github/ai/review.mjs` ne figurent dans aucun rapport lcov. Deux options, au choix du propriétaire de `ci.yml` et de `sonar-project.properties` (non modifiés ici) :
1. Ajouter `.github/ai/review-lib.test.mjs` à la commande `node --experimental-test-coverage --test ...` du job `test-operations` de `ci.yml` (le test existe et réussit hors ligne). `review.mjs` (appel Bedrock) restera peu couvert ; l'ajout de `.github/ai/review.mjs` à `sonar.coverage.exclusions` est alors justifié (code d'orchestration réseau).
2. Ajouter `.github/ai/**` à `sonar.coverage.exclusions`.
Détails : `docs/devsecops/evidence/sonarcloud-pr.md`.
- Soumettre le formulaire d'usage Anthropic dans la console Amazon Bedrock (compte AWS du projet) pour activer le modèle principal eu.anthropic.claude-haiku-4-5-20251001-v1:0 de la revue IA. Sans cela, la revue utilise le modèle de repli Nova Lite (ResourceNotFoundException, reproduit le 2026-12-21).
