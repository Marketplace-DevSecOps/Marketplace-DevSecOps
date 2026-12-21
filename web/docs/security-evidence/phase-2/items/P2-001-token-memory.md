# P2-001 — token memory

- **Résultat :** PASS
- **Observation :** In `api.test.ts`, a token is held by the module and localStorage remains empty. This proves the client storage choice in a unit environment only.
- **Référence de preuve :** web/src/services/api.test.ts; reports/vitest-verbose-output.txt
- **Mapping :** WSTG-SESS; ASVS 5.0 V7 Session Management / V3 Web Frontend Security
- **Capture :** aucune nouvelle capture; une capture Phase 1 est citée uniquement lorsqu'elle illustre le même scénario. Les sorties machine restent les preuves principales pour les tests non visuels.
