# P2-009 — invalid login

- **Résultat :** PASS earlier, not rerun
- **Observation :** Phase 1 logged a real 401 with generic credentials text. This phase does not claim a new execution.
- **Référence de preuve :** ../END_TO_END_SECURITY_EVIDENCE.md; ../../screenshots/end-to-end/E2E_014_invalid_credentials_generic_error.png
- **Mapping :** WSTG-ATHN; ASVS 5.0 V6 Authentication
- **Capture :** aucune nouvelle capture; une capture Phase 1 est citée uniquement lorsqu'elle illustre le même scénario. Les sorties machine restent les preuves principales pour les tests non visuels.
