# P2-039 — ci permissions

- **Résultat :** PARTIAL static inspection
- **Observation :** Workflow permissions are generally contents:read; some actions use mutable tags. No workflow was changed or executed.
- **Référence de preuve :** ../PHASE_2_ADVANCED_SECURITY_AUDIT.md; repository .github/workflows inspection
- **Mapping :** OWASP A03:2025; ASVS 5.0 V13 Configuration / V15 Secure Coding and Architecture
- **Capture :** aucune nouvelle capture; une capture Phase 1 est citée uniquement lorsqu'elle illustre le même scénario. Les sorties machine restent les preuves principales pour les tests non visuels.
