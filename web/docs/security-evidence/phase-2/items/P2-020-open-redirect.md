# P2-020 — open redirect

- **Résultat :** PASS simulated
- **Observation :** The UI unit journey rejects an external login return destination. No authenticated login was performed in this phase.
- **Référence de preuve :** reports/vitest-verbose-output.txt; src/app/App.test.tsx
- **Mapping :** WSTG-CLNT; ASVS 5.0 V2 Validation and Business Logic / V3 Web Frontend Security
- **Capture :** aucune nouvelle capture; une capture Phase 1 est citée uniquement lorsqu'elle illustre le même scénario. Les sorties machine restent les preuves principales pour les tests non visuels.
