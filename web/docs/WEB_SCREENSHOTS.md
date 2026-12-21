# Captures Web

L’index des preuves de sécurité est [`security-evidence/README.md`](security-evidence/README.md); la matrice détaillée est [`WEB_SECURITY_EVIDENCE.md`](WEB_SECURITY_EVIDENCE.md).

## Preuves techniques

Dossier : [`security-evidence/screenshots/`](security-evidence/screenshots/).

- `SEC_001` à `SEC_005` : captures Playwright d’applications locales, données de démonstration ou réponse fixture; statut **SIMULÉ** vis-à-vis des services distants.
- `SEC_006` à `SEC_017` et `SEC_022` à `SEC_026` : rendus de résultats Vitest enregistrés; les tests emploient des mocks/fixtures et restent **SIMULÉS**.
- `SEC_018` à `SEC_020` : résultats des tests HTTP du serveur statique local isolé; ils ne prouvent pas la configuration d’un hébergement distant.
- `SEC_021` : résumé réel du JSON `npm audit`, zéro vulnérabilité connue au moment de l’exécution.

Les 26 PNG ont été vérifiés : SEC_001–SEC_005 mesurent 1280 × 800; SEC_006–SEC_026 mesurent 1440 × 1000. Les dernières images sont des rendus de rapports techniques, pas des captures décoratives de l’interface. Les rapports sources sont dans `security-evidence/reports/`.

Les autres captures historiques sous `captures/` ont été préservées et ne sont pas utilisées comme preuve de sécurité dans cette matrice.
