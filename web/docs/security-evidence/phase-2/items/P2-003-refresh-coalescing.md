# P2-003 — refresh coalescing

- **Résultat :** PASS
- **Observation :** Parallel simulated 401 responses produce one refresh and retry with the renewed token.
- **Référence de preuve :** web/src/services/api.test.ts; reports/vitest-verbose-output.txt
- **Mapping :** WSTG-SESS; ASVS 5.0 V7 Session Management
- **Capture :** aucune nouvelle capture; une capture Phase 1 est citée uniquement lorsqu'elle illustre le même scénario. Les sorties machine restent les preuves principales pour les tests non visuels.
