# P2-007 — private route

- **Résultat :** PASS UI demo
- **Observation :** Edge redirected an unauthenticated browser from a private route to login with no write request. UI routing is not server authorization.
- **Référence de preuve :** reports/playwright-mode-true.txt; ../../screenshots/SEC_034_private_route_redirect.png
- **Mapping :** WSTG-ATHZ; ASVS 5.0 V8 Authorization
- **Capture :** aucune nouvelle capture; une capture Phase 1 est citée uniquement lorsqu'elle illustre le même scénario. Les sorties machine restent les preuves principales pour les tests non visuels.
