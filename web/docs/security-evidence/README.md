# Registre des preuves Web

SEC_001–SEC_033 sont des captures Edge authentiques des sorties brutes des outils. SEC_034–SEC_037 montrent des états réels du frontend RetroMarket en mode API local, sans interception Playwright. Les contrôles avec mocks sont marqués `SIMULÉ`; SEC_005 conserve l’échec du premier run démo, SEC_027 montre le test avec réponse 500 injectée passé en mode API local. Les essais authentifiés et le Backend déployé ne sont pas prouvés ici.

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
| SEC_034 | Route privée `/profil` redirigée | Edge + Playwright, application API-mode réelle; URL finale assertionnée par le test | [PNG](screenshots/SEC_034_private_route_redirect.png) |
| SEC_035 | E-mail de login mal formé rejeté | Edge + Playwright; alerte visible, aucun POST | [PNG](screenshots/SEC_035_auth_form_validation.png) |
| SEC_036 | Valeur HTML de recherche inerte | Edge + Playwright et API locale GET; pas de dialogue/nœud injecté | [PNG](screenshots/SEC_036_xss_search_input.png) |
| SEC_037 | Erreur produit HTTP 404 neutre | Edge + Playwright; GET réel à l’API locale | [PNG](screenshots/SEC_037_real_api_404_error.png) |

Fichiers PNG exacts, contrôle, test, source, statut et action: [`../WEB_SECURITY_EVIDENCE.md`](../WEB_SECURITY_EVIDENCE.md). Risques/owners: [`../WEB_REMAINING_RISKS.md`](../WEB_REMAINING_RISKS.md). Les images sont toutes 1440 × 900 px. Elles reproduisent l’affichage brut des journaux de test/audit dans Edge; aucun rendu graphique de preuve n’a été fabriqué.

Les quatre dernières images montrent l’interface applicative; les autres montrent la sortie technique. Les captures applicatives ont toutes été prises sans mode démo ni réponse d’API interceptée. Login réel, session, logout, expiration et headers de staging restent non validés faute de compte/environnement autorisé.
