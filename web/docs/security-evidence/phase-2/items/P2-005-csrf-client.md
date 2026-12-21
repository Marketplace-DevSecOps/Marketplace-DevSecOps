# P2-005 — csrf client

- **Résultat :** PASS client-side
- **Observation :** Missing/malformed CSRF cookie prevents fetch. Server-side CSRF is not implied by this unit test.
- **Référence de preuve :** web/src/services/api.test.ts; reports/vitest-verbose-output.txt
- **Mapping :** WSTG-SESS; ASVS 5.0 V3 Web Frontend Security / V4 API and Web Service / V7 Session Management
- **Capture :** aucune nouvelle capture; une capture Phase 1 est citée uniquement lorsqu'elle illustre le même scénario. Les sorties machine restent les preuves principales pour les tests non visuels.
