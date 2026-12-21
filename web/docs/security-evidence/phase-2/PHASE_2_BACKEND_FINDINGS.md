# Phase 2 — Constats à transmettre au propriétaire Backend

Ce document ne rapporte pas de vulnérabilité Backend nouvellement reproduite. Aucune sonde d'écriture ou d'injection n'a été adressée à l'API de développement. La base active de l'API est `marketplace_dev`; le conteneur de test distinct `marketplace-db-test-1` expose `marketplace_test`, mais aucun service Backend de cette session ne s'y connecte.

| ID | Contrôle à réaliser | Endpoint / scénario à reproduire dans sandbox | Résultat attendu | État / propriétaire |
|---|---|---|---|---|
| B-01 | BOLA produit, lecture et modification | Deux vendeurs jetables A/B; GET détail et PATCH/DELETE d'une annonce A comme B | Refus serveur neutre; aucune ligne modifiée | Non testé Phase 2; Mohamed |
| B-02 | BOLA conversations/messages | Conversation A/B; compte C hors conversation tente GET historique et émission contrôlée | Refus neutre, aucun contenu ni message stocké | Non testé Phase 2; Mohamed + Anas |
| B-03 | RBAC | Compte utilisateur simple vers chaque route admin réellement déclarée | 403/404 conforme au contrat, aucun effet métier | Routes/roles à confirmer; Mohamed |
| B-04 | Injection SQL / opérateurs | Probes de query uniquement sur base de test dédiée, état DB relevé avant/après | Résultats validés comme texte, validation 400; état inchangé | Non lancé car API active sur DB dev; Mohamed |
| B-05 | Mass assignment | sellerId, status, currency, id et objets imbriqués sur mutations d'annonce de test | Champs interdits refusés; propriétaire/version inchangés | Non testé en Phase 2; Mohamed |
| B-06 | Expiration/révocation | Jeton/session test à durée connue, endpoint privé après échéance | 401, aucun ancien jeton réactivé | Non testé en Phase 2; Mohamed |
| B-07 | Upload | MIME discordant, taille limite, URL signée expirée, accès croisé | Validation serveur et stockage privé conformes | Non testé; Mohamed/DevSecOps |
| B-08 | Headers et transport | Origine staging HTTPS derrière proxy/CDN: CSP, CORS, HSTS, cache privé | Headers présents et cohérents à l'origine publique | En attente staging; Mohamed/DevSecOps |
| B-09 | Logs / erreurs | Erreurs 4xx/5xx et requêtes refusées avec identifiants corrélés | Aucun secret, token, SQL ou PII non requis dans réponse/log | Non audité côté prod; Mohamed |
| B-10 | Password reset | Inventaire routes et mail catcher local | Si absent: marquer explicitement non implémenté; si présent: expiration, single-use, non-énumération | Aucun flow identifié dans la revue antérieure; Mohamed |

## Sécurité d'exécution test proposée

Le conteneur `marketplace-db-test-1` est distinct du conteneur `marketplace-db-dev-1`, sa base s'appelle `marketplace_test`, il est publié en loopback et configuré avec stockage temporaire. Pour les scénarios d'écriture, le Backend doit être lancé explicitement avec `DATABASE_URL` pointant vers `db-test/marketplace_test`; le processus existant sur le port 3000 ne satisfait pas ce prérequis. Le garde de test du Backend refuse déjà les noms de DB non-test et les URLs non locales. La Phase 2 n'a pas réutilisé les comptes A/B ni touché à leur session résiduelle documentée en Phase 1.
