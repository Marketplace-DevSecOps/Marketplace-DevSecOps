# P2-034 — static headers

- **Résultat :** PASS local HTTP tests
- **Observation :** Vitest checked CSP, nosniff, frame denial, COOP, referrer and Permissions-Policy on the Web static server.
- **Référence de preuve :** reports/vitest-verbose-output.txt; server.test.mjs
- **Mapping :** WSTG-CONF; ASVS 5.0 V3 Web Frontend Security / V13 Configuration
- **Capture :** aucune nouvelle capture; une capture Phase 1 est citée uniquement lorsqu'elle illustre le même scénario. Les sorties machine restent les preuves principales pour les tests non visuels.
