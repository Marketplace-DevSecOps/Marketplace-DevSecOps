# Captures de sécurité Web

Le dossier [`security-evidence/screenshots/`](security-evidence/screenshots/) contient 37 captures PNG réelles. SEC_001–SEC_033 montrent via Edge des extraits lisibles des sorties exactes enregistrées par Playwright, Vitest, le test HTTP local ou `npm audit`; elles ne sont pas des captures du magasin. SEC_034–SEC_037 montrent des états de l’application RetroMarket réelle en mode API local. Les dimensions sont 1440 × 900 px. Les tests unitaires/fixtures sont marqués `SIMULÉ` dans la matrice, même si leur exécution et leur capture sont réelles. SEC_005 conserve l’échec en mode démo; SEC_027 montre le test avec 500 fixture passé en mode API local.

| ID | Contrôle | Source de la capture | Résultat / limite |
|---|---|---|---|
| SEC_001 | Assistant, contenu inerte | Playwright | PASS, UI locale démo |
| SEC_002 | Route privée sans session | Playwright | PASS, garde UI seulement |
| SEC_003 | Formulaire auth invalide | Playwright | PASS, aucun login |
| SEC_004 | XSS paramètre catalogue | Playwright | PASS, démo locale |
| SEC_005 | Erreur API neutre, essai en mode démo | Playwright | FAIL réel; appel intercepté absent |
| SEC_006–SEC_017 | Session client, redirection, DTO, image, ACK et historique | Vitest | PASS avec fetch/API/S3/socket mocks selon le test |
| SEC_018–SEC_020 | Headers, méthodes/chemins statiques, origine CSP | Vitest HTTP | PASS sur serveur local isolé seulement |
| SEC_021 | Advisories npm | npm audit | PASS au moment de la commande, 0 vulnérabilité |
| SEC_022–SEC_026 | Origine API, rate-limit, cleanup, IA sans session et annonce invalide | Vitest | PASS local; mocks/fixtures selon le test |
| SEC_027 | Erreur API avec réponse 500 de test injectée | Playwright | PASS simulé; aucun Backend appelé |
| SEC_028–SEC_033 | Contenu utilisateur, erreur assistant, HTTPS, Socket.IO et upload | Vitest | PASS simulé/local selon le test; aucun Backend réel appelé |
| SEC_034 | Route `/profil` sans session | Edge + Playwright, app locale API-mode | PASS; redirection vers `/connexion` assertée par le test; screenshot de page sans chrome navigateur |
| SEC_035 | Validation de login avec e-mail mal formé | Edge + Playwright, app locale API-mode | PASS; message visible et aucun POST |
| SEC_036 | Payload de type HTML dans recherche | Edge + Playwright, API locale GET | PASS pour le champ de recherche; valeur inerte, pas de dialogue ni de nœud image injecté |
| SEC_037 | Détail d’un produit UUID inexistant | Edge + Playwright + réponse réelle API HTTP 404 | PASS; message neutre sans détails techniques |

Les captures SEC_034–SEC_037 ne couvrent pas un login Backend, une session authentifiée, un logout, une expiration, un 500 réel ou des headers de staging. Ces parcours restent en attente d’un compte/environnement autorisé.

Inventaire complet, source, résultat, statut et action: [`WEB_SECURITY_EVIDENCE.md`](WEB_SECURITY_EVIDENCE.md). Registre R-01–R-12: [`WEB_REMAINING_RISKS.md`](WEB_REMAINING_RISKS.md). Les artefacts texte source sont sous [`security-evidence/reports/`](security-evidence/reports/).
