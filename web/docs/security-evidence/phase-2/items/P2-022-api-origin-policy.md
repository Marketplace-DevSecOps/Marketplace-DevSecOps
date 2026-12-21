# P2-022 — api origin policy

- **Résultat :** PASS client unit
- **Observation :** A compiled client refuses remote HTTP and accepts loopback HTTP only when explicitly allowed.
- **Référence de preuve :** reports/vitest-verbose-output.txt; src/services/api.test.ts
- **Mapping :** WSTG-CONF; ASVS 5.0 V12 Secure Communication / V13 Configuration
- **Capture :** aucune nouvelle capture; une capture Phase 1 est citée uniquement lorsqu'elle illustre le même scénario. Les sorties machine restent les preuves principales pour les tests non visuels.
