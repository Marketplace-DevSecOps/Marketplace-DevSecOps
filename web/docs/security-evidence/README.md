# Registre des preuves Web

Les 33 PNG sous `screenshots/` sont des captures Edge authentiques des sorties brutes des outils. Les contrôles avec mocks sont marqués `SIMULÉ`; SEC_005 conserve l’échec du premier run démo, SEC_027 montre le test avec réponse 500 injectée passé en mode API local. Rien ici ne prouve le Backend métier.

| IDs | État observé | Détail |
|---|---|---|
| SEC_001–SEC_004 | PASS, Playwright local/démo | [sortie Playwright](reports/pw-security-output.txt) |
| SEC_005 | FAIL du premier run Playwright en mode démo, conservé comme historique | [capture d’échec](screenshots/SEC_005_playwright_api_error_fail.png) |
| SEC_027 | PASS simulé, réponse 500 interceptée en mode API local | [sortie Playwright](reports/pw-api-error-output.txt) |
| SEC_028–SEC_033 | PASS, contenus/erreurs/transport, Socket.IO et upload | [sortie Vitest](reports/vitest-output.txt) |
| SEC_006–SEC_017 | PASS, Vitest avec contrôles client/mockés | [sortie Vitest](reports/vitest-output.txt) |
| SEC_018–SEC_020 | PASS, HTTP serveur statique local isolé | [sortie serveur](reports/http-tests-output.txt) |
| SEC_021 | PASS, audit instantané | [sortie npm](reports/npm-audit-output.txt), [JSON](reports/npm-audit-latest.json) |
| SEC_022–SEC_026 | PASS, Vitest local/mocké | [sortie Vitest](reports/vitest-output.txt) |

Fichiers PNG exacts, contrôle, test, source, statut et action: [`../WEB_SECURITY_EVIDENCE.md`](../WEB_SECURITY_EVIDENCE.md). Risques/owners: [`../WEB_REMAINING_RISKS.md`](../WEB_REMAINING_RISKS.md). Les images sont toutes 1440 × 900 px. Elles reproduisent l’affichage brut des journaux de test/audit dans Edge; aucun rendu graphique de preuve n’a été fabriqué.
