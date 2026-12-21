# P2-004 — stale refresh

- **Résultat :** PASS
- **Observation :** A delayed refresh response after logout/account switch is not restored. This uses a mocked fetch transport.
- **Référence de preuve :** web/src/services/api.test.ts; reports/vitest-verbose-output.txt
- **Mapping :** WSTG-SESS; ASVS 5.0 V7 Session Management
- **Capture :** aucune nouvelle capture; une capture Phase 1 est citée uniquement lorsqu'elle illustre le même scénario. Les sorties machine restent les preuves principales pour les tests non visuels.
