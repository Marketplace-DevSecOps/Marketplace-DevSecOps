# P2-021 — static path traversal

- **Résultat :** PASS local HTTP test
- **Observation :** The static server rejects an encoded escaping path. This covers the local Web static server test only.
- **Référence de preuve :** reports/vitest-verbose-output.txt; server.test.mjs
- **Mapping :** WSTG-CONF; ASVS 5.0 V13 Configuration
- **Capture :** aucune nouvelle capture; une capture Phase 1 est citée uniquement lorsqu'elle illustre le même scénario. Les sorties machine restent les preuves principales pour les tests non visuels.
