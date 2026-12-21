# Captures de sécurité Web

Le dossier [`security-evidence/screenshots/`](security-evidence/screenshots/) contient 33 captures PNG réelles. Elles affichent via Edge des extraits lisibles des sorties exactes enregistrées par Playwright, Vitest, le test HTTP local ou `npm audit`; elles ne sont ni des captures du magasin/démo, ni des cartes composées. Taille commune vérifiée : 1440 × 900 px. Les tests unitaires/fixtures sont marqués `SIMULÉ` dans la matrice, même si leur exécution et leur capture sont réelles. SEC_005 conserve l’échec en mode démo; SEC_027 montre le test avec 500 fixture passé en mode API local.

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

Inventaire complet, source, résultat, statut et action: [`WEB_SECURITY_EVIDENCE.md`](WEB_SECURITY_EVIDENCE.md). Registre R-01–R-12: [`WEB_REMAINING_RISKS.md`](WEB_REMAINING_RISKS.md). Les artefacts texte source sont sous [`security-evidence/reports/`](security-evidence/reports/).
