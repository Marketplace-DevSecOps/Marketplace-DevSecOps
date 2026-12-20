# Risques Web encore ouverts

| ID | Risque | Impact | Responsable | Action recommandée | État |
|---|---|---|---|---|---|
| R-01 | Flags de cookie, rotation refresh, révocation/logout et CSRF serveur non vérifiés | Session volée, forgée ou non révoquée si configuration serveur déficiente | Mohamed | Spécifier et vérifier les cookies/CSRF en environnement d’intégration HTTPS avec compte de test | Bloqué / non vérifié |
| R-02 | Les routes UI protégées ne prouvent pas l’autorisation serveur | Accès/modification d’objets d’autrui si Backend manque un contrôle objet | Mohamed | Vérifier BOLA/contrôles propriétaires sur routes utilisateurs, produits, messages | À valider côté Backend |
| R-03 | Origine CORS et headers production inconnus | Exposition cross-origin/clickjacking/config faible | Mohamed + Abdelilah | Capturer réponses du vrai hôte HTTPS; CORS allowlist, CSP, HSTS, nosniff, frame, referrer, permissions | Nécessite staging |
| R-04 | DTO produit sans image structurée | Pas d’image API fiable; URLs arbitraires à venir peuvent introduire abus | Mohamed | Approuver contrat image et règles stockage/type/host/alt/ordre | Bloqué contrat |
| R-05 | Session test authentifiée manquante | Profil, listings et historique réel non validés en E2E | Mohamed | Fournir compte sandbox non sensible et durée de validité via canal sécurisé | Bloqué accès |
| R-06 | Réconciliation et temps réel multi-client non exécutés dans cette phase | Messages perdus/doublons, reprise ou révocation incorrecte | Anas + Backend | Définir sandbox isolé, exécuter suite d’intégration avec données jetables autorisées | Non vérifié; suite existante écrit |
| R-07 | Assistant API non appelé | Quota, erreurs provider/mock, sécurité prompts et réponses non vérifiés | Abdelilah | Contrat/test quota isolé, comptes/données synthétiques et limites documentées | Non vérifié |
| R-08 | HSTS et `Cache-Control` API privés non vérifiés | Downgrade TLS ou cache de données sensibles sur proxy/client | Mohamed + Abdelilah | Contrôler TLS/HSTS et `no-store` des réponses privées sur staging/production | Dépend environnement |
| R-09 | SCA/SAST sont des instantanés locaux | Nouvelle advisory ou issue de code peut apparaître après cette date | Abdelilah + Web | Rejouer npm audit et contrôles automatisés lors du build d’intégration | 0 vulnérabilité déclarée au contrôle du 20-12-2026 |
| R-10 | Retry de message explicitement autorisé après refresh dépend de l’idempotence Backend | Doublon si la clé client n’est pas appliquée atomiquement | Mohamed + Anas | Confirmer persistance/idempotence pour `clientMessageId` et couvrir par sandbox | Contrat à confirmer |
| R-11 | Les sorties UI et validations restent bypassables par client modifié | Entrées ou actions non valides traitées si serveur fait confiance au navigateur | Mohamed | Validation, limites, auth et authz côté API sur chaque mutation | Contrôle serveur requis |
| R-12 | Captures démo et fixtures locales peuvent être confondues avec des données réelles | Présentation erronée des preuves | Hanane / relecteur | Garder le bandeau démo, nommer le mode et exclure ces captures des preuves d’intégration réelle | Documenté |

Pas de vulnérabilité critique confirmée dans les contrôles Web exécutés; cela ne signifie pas absence de vulnérabilité dans l’application complète. L’intégration sur `develop` doit attendre les validations d’équipe et l’examen du diff.
