# Phase 2 — Couverture OWASP

Références de classement : [OWASP Top 10:2025](https://top10.owasp.org/2025/0x00_2025-Introduction/), [ASVS 5.0.0](https://asvs.owasp.org/) et [WSTG latest](https://wstg.owasp.org/latest/). Cette table décrit les contrôles du périmètre Web réellement examinés; elle ne constitue pas une attestation de conformité ASVS.

| OWASP Top 10:2025 | Application à RetroMarket Web | État de cette phase | Suite nécessaire |
|---|---|---|---|
| A01 Broken Access Control | Redirections UI, BOLA/IDOR, RBAC, propriété des annonces et conversations | Redirection UI testée; contrôles serveur BOLA/RBAC bloqués | Backend de test relié à `marketplace_test`, données temporaires A/B, tests serveur indépendants |
| A02 Security Misconfiguration | CSP, headers statiques, CORS, HSTS, cache et config d'origine | Headers du serveur statique testés par Vitest; staging HTTPS absent | Vérifier production derrière son proxy/CDN |
| A03 Software Supply Chain Failures | npm audit, intégrité des dépendances, SAST, scanners et provenance | `npm audit` à 0; lint et SAST indisponibles; pas de SBOM/provenance exécutée | Restaurer les dépendances locales selon lockfile, relancer les outils dans CI autorisé |
| A04 Cryptographic Failures | HTTPS de l'API et transport d'upload; secrets/token côté client | Politique URL/API contrôlée; token d'accès en mémoire | Vérifier TLS/HSTS en staging; ne pas conclure sur chiffrement de stockage serveur |
| A05 Injection | XSS DOM, HTML d'erreur, SQL injection API, paramètres | XSS frontend limité et tests unitaires; injections serveur bloquées faute de DB/API isolée | Exécuter les probes seulement sur sandbox dédié |
| A06 Insecure Design | Frontières démo/API, séparation validation UI/autorisation serveur, quota IA | Séparation documentée; assistant non appelé; plusieurs risques métier restent ouverts | Revue menace et validation métier/API entre propriétaires |
| A07 Authentication Failures | Validation, session, refresh, logout, expiration, enumeration | Client et scénarios antérieurs documentés; expiration Phase 2 bloquée | Test API isolé avec compte jetable et horloge contrôlée approuvée |
| A08 Software or Data Integrity Failures | DTO stricts, réponse d'erreur, images et upload | Validation client testée; upload et DTO serveur partiellement non testés | Vérifier signatures, transformations, autorisation et payloads sur API sandbox |
| A09 Security Logging & Alerting Failures | Données sensibles/logs de navigateur | Scan frontend limité; logs serveur de production non audités ici | Revue Backend/DevSecOps de redaction, corrélation et alerting |
| A10 Mishandling of Exceptional Conditions | Réponse 500, timeout, schéma invalide, refresh/logout concurrent | Cas UI simulés et suite Vitest passés | Ajouter scénarios réseau réels isolés; ne pas inférer le comportement du serveur |

## Références WSTG / ASVS utiles

| Sujet | Référence d'orientation | État |
|---|---|---|
| Authentification et session | WSTG-ATHN / WSTG-SESS; ASVS 5.0 V6 (Authentication), V7 (Session Management) | Plusieurs contrôles client testés; expiration réelle non vérifiée |
| Contrôle d'accès | WSTG-ATHZ; ASVS V8 | Serveur BOLA/RBAC non testable ici |
| Validation et XSS | WSTG-INPV; ASVS 5.0 V1 (Encoding and Sanitization), V2 (Validation and Business Logic), V3 (Web Frontend Security) | Contrôles React/Zod testés; contenu API stocké non testé |
| Configuration et headers | WSTG-CONF; ASVS 5.0 V3 (Web Frontend Security), V13 (Configuration) | Serveur statique local testé; HTTPS de déploiement en attente |
| Erreurs | WSTG-ERRH; ASVS V16 | Erreur UI simulée et erreur API 404 antérieure documentées |
| Upload | WSTG-BUSL / WSTG-ATHZ; ASVS 5.0 V5 (File Handling) | Validation locale seulement, upload réel non exécuté |
