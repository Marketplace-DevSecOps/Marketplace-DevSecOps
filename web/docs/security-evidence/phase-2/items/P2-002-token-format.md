# P2-002 — token format

- **Résultat :** PASS
- **Observation :** A token containing whitespace is rejected by the client setter. No live credential was used.
- **Référence de preuve :** web/src/services/api.test.ts; reports/vitest-verbose-output.txt
- **Mapping :** WSTG-SESS; ASVS 5.0 V7 Session Management / V3 Web Frontend Security
- **Capture :** aucune nouvelle capture; une capture Phase 1 est citée uniquement lorsqu'elle illustre le même scénario. Les sorties machine restent les preuves principales pour les tests non visuels.
