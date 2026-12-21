# SAST — nouvelle validation du 21 décembre 2026

Le workflow sast.yml couvre PR, develop, staging, feature/**. La branche de démonstration a été retirée des déclencheurs après la preuve. Web utilise désormais son propre lockfile et npm run lint. Droits contents read, actions et image épinglées. Semgrep applique six jeux du registre (versions évolutives) et une règle locale contre eval. Le rapport JSON doit contenir des chemins analysés et aucune alerte ERROR. L’artefact semgrep contient semgrep.json, semgrep.sarif et semgrep.txt. Ne pas republier les extraits de source des rapports bruts.

| Révision | Observation | Suite |
|---|---|---|
| [6ff5b98](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50714435239) | ESLint réussi, Semgrep échoué, 1 ERROR missing-user sur backend/dockerfile:39, 20 WARNING et 9 diagnostics de lecture. | La cible ci de Compose était privilégiée. Le runtime utilisait déjà node. |
| [186f4c0](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50714965108) | 473 chemins, 0 ERROR, 19 WARNING. Deux jobs réussis. | Cible ci reconstruite localement, id retourne 1001, /app et node_modules accessibles en écriture, typecheck réussi. setup-node épinglé dans deploy-aws. |
| [cf27659](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50715095165) | ESLint réussi. Semgrep échoué avec github.marketplace-no-eval dans security-fixtures/sast-demo.test.js. | Fichier sans import hors applications, uniquement sur demo/sast-block. |
| [effaf84](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50715207871) | Deux jobs réussis après retrait. | git diff --exit-code 186f4c0 effaf84 vide. Ne pas fusionner cette branche. |

Les 19 avertissements restent visibles. Le préfixe réseau CloudFront limite l’accès EC2, voir [arbitrages](../../human-actions.md). Les autres concernent les références mutables et le checkout après workflow_run de ci.yml et cd.yaml. Vérifier les conditions de provenance avec Abdelilah. Aucun nosemgrep.

Les deux erreurs de lecture YAML ont disparu après clarification des chaînes du contrat et du message de règle. Le mode strict global arrêtait aussi le scan pour sept diagnostics PartialParsing. Le contrôle JSON ne tolère que les avertissements de ce type et code 3 dans les six fichiers ci-dessous. Il ne filtre aucun résultat de sécurité. Risque résiduel de couverture sur les fragments concernés, à réexaminer lors d’une mise à niveau.

- .github/workflows/ci.yml et iac-security.yml, fragments Bash interprétés par une règle YAML, contrôlés en complément par les jobs et les tests opérationnels.
- mobile/Dockerfile et web/Dockerfile, déclarations ENV multilignes, contrôlées par les builds et Trivy.
- web/src/app/App.tsx et LiveMessages.test.tsx, expressions de types TypeScript, contrôlées par ESLint, TypeScript et Vitest.

Scan Docker local complet interrompu sur montage Windows lent, code 137. Les conclusions ci-dessus proviennent des artefacts GitHub. Le [contrôle Sonar historique](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50704614660) reste à traiter séparément.
