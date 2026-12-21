# Revue de sécurité du Web Marketplace

Date de vérification : 21 décembre 2026. Périmètre : client React/TypeScript sous `web/` et serveur statique `web/server.mjs` dans ses tests isolés. Références de classement : [OWASP Top 10 2025](https://owasp.org/Top10/2025/), [OWASP ASVS](https://asvs.owasp.org/) et [OWASP WSTG](https://owasp.org/www-project-web-security-testing-guide/). Cette revue ne constitue ni un pentest complet ni une certification ASVS.

## Résumé des contrôles exécutés

- Rendu XSS : tests UI vérifient qu’un payload de test demeure du texte et n’ajoute pas de nœud actif. **SIMULÉ**, car exécuté sur le client local.
- Entrées, DTO, URL de redirection, images et fichiers : validations Web couvertes par Vitest. **SIMULÉ**, les tests utilisent des valeurs locales.
- Session, CSRF client, refresh et reprise : comportements couverts par tests unitaires avec `fetch` simulé. Ils ne prouvent ni cookies ni protections du serveur.
- CSP et autres en-têtes : testés sur la réponse HTTP d’un serveur statique Node local isolé. **VALIDÉ RÉELLEMENT** pour ce serveur et ce test uniquement; staging/production non vérifiés.
- Chemins et méthodes : testés sur le même serveur statique local isolé.
- Dépendances : npm audit a terminé avec exit 0 et zéro vulnérabilité connue le 21 décembre 2026.
- Suite exécutée : 93/93 tests, 19/19 suites sur 9 fichiers de test; 4/4 scénarios Playwright de sécurité; build TypeScript/Vite réussi.

## Applicabilité OWASP

| Référence | Vérification Web | État et portée |
|---|---|---|
| A01 Broken Access Control | Routes privées côté UX; destination de retour interne | Redirection sans session simulée; l’autorisation d’objet/action demeure une responsabilité Backend et n’est pas validée. |
| A02 Security Misconfiguration | CSP, `nosniff`, anti-frame, Referrer Policy, COOP, Permissions Policy; origine CSP | Headers de serveur statique local validés par HTTP de test. Hébergement, TLS, HSTS, CORS et politique de cache non validés. |
| A03 Software Supply Chain Failures | `npm audit` | Zéro advisory connue lors de l’exécution; provenance, SBOM et pipeline partagé non évalués. |
| A04 Cryptographic Failures | Rejet du HTTP distant; origine upload HTTPS; secrets frontend | Garde de configuration testée localement. TLS de production et cookies réels non vérifiés. |
| A05 Injection | React text rendering; paramètres; validation image | Cas testés localement; pas de rendu HTML riche autorisé par cette preuve. |
| A06 Insecure Design | Validation des formulaires/DTO et limitations client | Tests de schéma locaux; le serveur doit répéter les validations et imposer les règles métier. |
| A07 Authentication Failures | Token en mémoire, refresh, routes et validation de saisie | Tests unitaires/UI simulés; fournisseur d’identité, cookies et rotation serveur non testés. |
| A08 Software or Data Integrity Failures | DTO, ACK Socket.IO et séquence message | Tests unitaires avec données locales; protocole du serveur réel non validé. |
| A09 Security Logging and Alerting Failures | Gestion des messages UI et revue ciblée client | Logs de production non accessibles; absence de fuite côté Backend non démontrée. |
| A10 Mishandling of Exceptional Conditions | Messages neutres et retry | UI testée avec erreur API injectée; incident réel et observabilité non testés. |

## Preuves et actions

La matrice ligne par ligne, les captures, les résultats machine et les responsabilités figurent dans [`WEB_SECURITY_EVIDENCE.md`](WEB_SECURITY_EVIDENCE.md) et [`security-evidence/README.md`](security-evidence/README.md). Le vocabulaire de statut utilisé est : `VALIDÉ RÉELLEMENT`, `SIMULÉ`, `NON VALIDÉ`, `ACTION REQUISE`.

Priorités à traiter avant une revendication de sécurité intégrée : valider les sessions/cookies/CSRF et l’autorisation API sur un environnement sandbox avec Mohamed; vérifier les événements/historique Socket.IO réels avec Anas; vérifier quotas et authentification du service IA avec Abdelilah; vérifier CSP/TLS/HSTS/CORS et journaux sur l’hébergement avec les responsables Backend/DevSecOps.
