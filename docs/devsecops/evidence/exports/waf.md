# AWS WAF — web ACL marketplace-staging-cloudfront (us-east-1, CloudFront)

Export en lecture seule du 2026-12-21 16:12:40 UTC, compte <compte-aws>. Données brutes conservées hors Git (.agents/), seules les synthèses anonymisées sont versionnées.

Métriques CloudWatch AWS/WAFV2 (dimensions WebACL et Rule, somme sur 3 jours jusqu’à 2026-12-21T16:12:40Z ; le web ACL ne publie des données que depuis le 20/12 après-midi).

| Règle (priorité) | Métrique | Autorisées | Bloquées | Comptées |
|---|---|---|---|---|
| Total web ACL | ALL | 16734 | 2856 | 289 |
| rate-limit-per-ip (0) | marketplace-staging-rate-limit | — | 2129 | — |
| AWSManagedRulesAmazonIpReputationList (10) | marketplace-staging-ip-reputation | — | 0 | — |
| AWSManagedRulesCommonRuleSet (20) | marketplace-staging-common | — | 609 | — |
| AWSManagedRulesKnownBadInputsRuleSet (30) | marketplace-staging-known-bad-inputs | — | 118 | — |

La règle de limitation de débit (rate-limit-per-ip) produit 75 % des blocages. Les métriques ne disent pas quels clients ont été limités ; les échantillons ci-dessous ne couvrent que les 3 dernières heures. Les règles du web ACL ne publient pas de métrique « Allowed » propre : une requête non bloquée passe à la règle suivante. Les 289 requêtes comptées relèvent de règles de AWSManagedRulesCommonRuleSet en mode Count : list-metrics publie des CountedRequests pour SizeRestrictions_BODY (surcharge Terraform, corps de plus de 8 Kio), CrossSiteScripting_BODY_RC_COUNT et CrossSiteScripting_QUERYARGUMENTS_RC_COUNT.

## Requêtes échantillonnées (get-sampled-requests)

Fenêtre 2026-12-21T13:16:04Z → 2026-12-21T16:15:04Z (maximum 3 h imposé par AWS). Adresses IP, en-têtes, chaînes de requête et identifiants retirés : seuls action, règle, méthode, chemin normalisé et pays sont conservés.

### marketplace-staging-cloudfront

Population : 114 requêtes, 100 échantillons.

| Action | Règle | Méthode | Chemin | Pays | Poids |
|---|---|---|---|---|---|
| ALLOW | — | POST | /api/v1/assistant/chat | MA | 37 |
| ALLOW | — | GET | / | MA | 11 |
| ALLOW | — | GET | /api/v1/users/me | MA | 8 |
| ALLOW | — | GET | / | US | 7 |
| ALLOW | — | POST | /api/v1/auth/register | MA | 7 |
| ALLOW | — | GET | /assets/index-<hash>.js | MA | 6 |
| ALLOW | — | GET | /api/v1/users/me/products | MA | 5 |
| ALLOW | — | GET | /images/hero-still-life.jpg | MA | 5 |
| ALLOW | — | GET | /assets/index-BP49w-94.css | MA | 5 |
| ALLOW | — | GET | /images/bicycle.jpg | MA | 5 |
| ALLOW | — | GET | /socket.io/ | MA | 4 |
| ALLOW | — | POST | /api/v1/auth/mobile/login | MA | 4 |
| ALLOW | — | POST | /api/v1/auth/refresh | MA | 4 |
| ALLOW | — | GET | /api/v1/products | MA | 4 |
| ALLOW | — | GET | /images/camera.jpg | MA | 3 |
| ALLOW | — | GET | /images/chair.jpg | MA | 3 |
| ALLOW | — | GET | /api/v1/categories | MA | 3 |
| ALLOW | — | POST | /socket.io/ | MA | 2 |
| ALLOW | — | GET | /messages | MA | 2 |
| ALLOW | — | GET | /health | MA | 1 |
| ALLOW | — | GET | /api/v1/conversations/<id>/messages | MA | 1 |
| ALLOW | — | GET | /index.html | MA | 1 |
| ALLOW | — | GET | /api/v1/conversations | MA | 1 |
| ALLOW | — | HEAD | / | MA | 1 |
| ALLOW | — | GET | /api/v1/health | MA | 1 |
| ALLOW | — | GET | /login | MA | 1 |
| ALLOW | — | GET | /favicon.svg | MA | 1 |

### marketplace-staging-common

Population : 2 requêtes, 2 échantillons.

| Action | Règle | Méthode | Chemin | Pays | Poids |
|---|---|---|---|---|---|
| BLOCK | AWS#AWSManagedRulesCommonRuleSet#CrossSiteScripting_BODY | POST | /api/v1/assistant/chat | MA | 1 |
| COUNT | AWS#AWSManagedRulesCommonRuleSet#SizeRestrictions_BODY | POST | /api/v1/assistant/chat | MA | 1 |

### marketplace-staging-ip-reputation

Population : 0 requêtes, 0 échantillons.

Aucune requête correspondante dans la fenêtre.

### marketplace-staging-known-bad-inputs

Population : 0 requêtes, 0 échantillons.

Aucune requête correspondante dans la fenêtre.

### marketplace-staging-rate-limit

Population : 0 requêtes, 0 échantillons.

Aucune requête correspondante dans la fenêtre.

Dans la fenêtre échantillonnée, la règle CrossSiteScripting_BODY a bloqué un POST /api/v1/assistant/chat et SizeRestrictions_BODY en a compté un autre (surcharge en Count, corps de plus de 8 Kio).
