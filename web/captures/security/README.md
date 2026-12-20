# Index des preuves visuelles de sécurité Web

Ces captures ont été produites par Microsoft Edge via Playwright. Viewport CSS de chaque image : **1280 × 800**. Les captures 001–004 sont des scénarios locaux en mode démo. La capture 005 utilise une réponse HTTP 500 de fixture interceptée dans le navigateur. Aucune ne constitue une preuve de sécurité Backend.

| Fichier | Exigence/scénario | Test qui a produit la preuve | Données et limites |
|---|---|---|---|
| `SEC_001_assistant-texte-inerte-1280x800.png` | XSS : texte HTML non fiable reste inerte | `web/e2e/group-4-security.spec.ts` — premier test | Payload fictif local; aucune API d’écriture |
| `SEC_002_profil-redirige-sans-session-1280x800.png` | Route privée redirigée sans session | `web/e2e/group-4-security.spec.ts` — premier test | Prouve l’UX Web, pas l’autorisation API |
| `SEC_003_auth-validation-invalide.png` | Validation auth et masquage de mot de passe | `web/e2e/group-4-security.spec.ts` — second test | E-mail invalide fictif; formulaire bloqué avant réseau |
| `SEC_004_catalogue-parametre-inerte-1280x800.png` | Paramètre URL hostile affiché comme texte | `web/e2e/group-4-additional-evidence.spec.ts` | Mode démo, payload synthétique, aucune écriture |
| `SEC_005_catalogue-erreur-api-neutre-1280x800.png` | Erreur API sans fuite de détail | `web/e2e/group-4-api-error-evidence.spec.ts` | Fixture locale 500; ne représente pas une API réelle |

## Contrôles non visuels

Les vérifications CSRF, mémoire du jeton, refresh concurrent, redirections externes, validation DTO, headers serveur, politique HTTPS et npm audit sont liées à leurs tests/sorties dans `../docs/WEB_SECURITY_EVIDENCE.md` et `../docs/WEB_TESTS.md`. Aucun screenshot terminal ou résultat artificiel n’est utilisé.

## Bilan rapide

- 15 contrôles (SEC-01 à SEC-15), 4 scénarios E2E de sécurité documentés, 5 captures réelles inspectées (1280 × 800), 3 contrôles principaux non testables sans Backend/staging/compte autorisé.
