# Triage DAST de staging

## Analyse du 21 décembre 2026 sur 113ae54 (run 50910910758, tentative 2)

[Run 50910910758](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50910910758), SHA `113ae542fe96650b0cfe0f1f10dde25b77d7f6f8` (fusion de la PR #71 sur staging). Job [DAST (authenticated ZAP)](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50910910758/job/157175075896) réussi de 22:40:20 à 22:48:50 UTC : scan API authentifié 22:40:28–22:46:29, scan actif 22:46:30–22:48:42, les deux contrôles de validité WAF et la porte « HIGH hors liste d’exceptions » réussis. ZAP 2.16.1 épinglé par empreinte. La tentative 1 n’a pas exécuté le DAST (smoke test en échec puis retour arrière, voir [la fiche CD](../cd/README.md)).

Empreintes SHA-256 des rapports de l’artefact `zap-reports` (calculées localement) :

```text
a888a6ed12f723539d077173e84e4fa1a9849703a52b725f06078ca115cfe2d7  api-scan.json
b59a0e4369d654f2520901ff29f34e2a2f486e958e6172dd6e966ade64f1124f  full-scan.json
```

### Alertes

Aucune alerte High. `.github/zap/allowlist.json` reste vide (`"allowed": []`) : aucune exception ajoutée.

| Plugin | Alerte | Risque (confiance) | Rapport | Nombre | Exemples | Classement |
|---|---|---|---|---:|---|---|
| 40025 | Proxy Disclosure | Medium (Medium) | full-scan | 4 | `GET /`, `/robots.txt`, `/sitemap.xml` | Accepté : CDN public attendu |
| 100001 | Unexpected Content-Type was returned | Low (High) | api-scan | 150 | `GET /api/v1/products?…` (58), `/conversations/{id}/messages?…` (30), `/users/me/products?…` (29) | Faux positif : pages de blocage WAF et CloudFront |
| 10116 | ZAP is Out of Date | Low (High) | les deux | 1 + 1 | `GET /`, `POST /api/v1/auth/refresh` | Réel (outillage), plan ci-dessous |
| 100000 | A Client Error response code was returned | Informational (High) | api-scan | 1750 | `DELETE /api/v1/products/{id}` | Attendu : 400 (1558), 403 (155), 404 (33), 409 (2), 401 (2) sur entrées fuzzées |
| 10111 | Authentication Request Identified | Informational (High) | api-scan | 1 | `POST /api/v1/auth/login` | Informatif |
| 10049 | Non-Storable Content | Informational (Medium) | les deux | 4 + 12 | `GET /api/v1/users/me` (`no-store`) | Attendu : `no-store` voulu sur l’API authentifiée |
| 10015 | Re-examine Cache-control Directives | Informational (Low) | api-scan | 4 | `/api/v1/categories` (`public, max-age=60`), `/health`, `/users/me` (`no-store`) | Attendu : catégories publiques en cache court, le reste `no-store` |

Bilan : 0 High, 1 Medium accepté, 2 Low (1 faux positif, 1 réel sans impact applicatif), 4 Informational. Aucune réponse 5xx (pas d’alerte « Server Error »). Aucune correction de code n’a été nécessaire.

### Justifications

- **40025, Proxy Disclosure (accepté).** Les quatre instances identifient uniquement « CloudFront » comme proxy et comme serveur, via TRACE, OPTIONS et TRACK. Le CDN est public et déjà visible dans le nom DNS `*.cloudfront.net`. Aucun autre composant (Caddy, Express, PostgreSQL) n’apparaît dans `otherinfo`. Caddy retire déjà l’en-tête `Server` (`header -Server` dans `infra/deploy/Caddyfile.web`). Masquer CloudFront est impossible sans retirer `Via` et `X-Amz-Cf-*`, que CloudFront ne permet pas de supprimer. Responsable : Mohamed. Revoir si un autre composant apparaît dans `otherinfo`.
- **100001, Unexpected Content-Type (faux positif, ticket #37).** Les 150 réponses HTML (137 GET, 11 POST, 2 PATCH) ne viennent pas d’Express. Corrélation requête par requête faite le 22/12/2026 dans CloudWatch Logs Insights, groupe `aws-waf-logs-marketplace-staging` (us-east-1), fenêtre 22:40:28–22:46:30 UTC : `filter action = "BLOCK" | fields httpRequest.httpMethod, httpRequest.uri, httpRequest.args` renvoie 222 blocages (CommonRuleSet 122 GET, 52 POST, 14 PATCH ; KnownBadInputsRuleSet 15 GET, 16 POST, 3 PATCH). En comparant méthode, chemin et chaîne de requête exacts, **146 des 150 instances correspondent à un blocage WAF**. Le WAF répond par sa page 403 HTML par défaut. Les 4 restantes sont des `POST` vers `/latest/meta-data/`, `/computeMetadata/v1/`, `/metadata/instance` et `/opc/v1/instance/` (sondes SSRF de métadonnées cloud). Elles sont hors `/api/*` : le comportement par défaut de CloudFront n’autorise que GET, HEAD et OPTIONS (`infra/main/cloudfront.tf`). CloudFront les refuse donc avec une page 403 HTML (`X-Cache: Error from cloudfront`) avant le WAF et l’origine. Vérifié par une requête manuelle le 22/12/2026. Aucune route Express n’a renvoyé de HTML : le backend répond en JSON via `notFoundHandler` et `errorHandler` (`backend/src/middlewares/errors.ts`). Ne pas désactiver les règles WAF. Amélioration possible, hors périmètre de cette PR : réponse personnalisée JSON pour les blocages WAF sur `/api/*`.
- **10116, ZAP is Out of Date (réel, outillage).** L’image `ghcr.io/zaproxy/zaproxy:2.16.1` est épinglée par empreinte dans `deploy-aws.yml` et `scheduled-security.yml`. Le risque est une couverture de règles moins récente, sans effet sur l’application. Plan : Mohamed met à jour l’image et son empreinte dans une PR dédiée, avec une exécution DAST complète sur staging avant fusion. Ce n’est pas une correction sûre à faire dans cette PR documentaire, car elle change l’outil de la porte.
- **100000, 10111, 10049, 10015 (informatifs).** Les 4xx sont les refus attendus des entrées invalides et des accès non autorisés. `no-store` est voulu sur les réponses authentifiées. `public, max-age=60` sur `/api/v1/categories` est voulu (données de référence publiques).

### Couverture authentifiée et exclusion de l’assistant

Requête Logs Insights du 22/12/2026, groupe `/marketplace/staging/app` (eu-north-1), même fenêtre API :

```text
filter req.url in ["/api/v1/users/me", "/api/v1/users/me/products", "/api/v1/conversations", "/api/v1/assistant/chat"]
| filter ispresent(res.statusCode)
| stats count(*) as n, min(@timestamp) as t by req.url, req.method, res.statusCode
| sort t asc
```

| Méthode et chemin sous /api/v1 | HTTP | Nombre | Première réponse UTC |
|---|---:|---:|---|
| GET /users/me | 200 | 1 | 22:41:03.200 |
| PATCH /users/me | 200 | 94 | 22:41:03.448 |
| POST /conversations | 404 | 5 | 22:41:05.259 |
| POST /conversations | 400 | 110 | 22:41:14.131 |
| GET /conversations | 200 | 18 | 22:41:21.066 |
| PATCH /users/me | 400 | 27 | 22:41:45.848 |

Les 200 sur les routes protégées montrent que le scan est authentifié. **Aucun appel à `/api/v1/assistant/chat` pendant le scan** : le filtre de contrat `.github/zap/prepare_contract.py` est vérifié sur l’image réelle, ce qui lève la réserve de l’analyse précédente (un POST assistant y figurait).

### Surveillance quotidienne (ZAP passif)

[Run 50937972870](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50937972870) de `scheduled-security.yml` sur develop, **lancé manuellement** (`workflow_dispatch`) le 22/12/2026 à 00:44 UTC : job [scan (zap)](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50937972870/job/157246589490) réussi. L’araignée part de `/index.html` (correctif 796301c), trouve 4 URL, et le plan se termine par « Automation plan succeeded! » avec `warnLevel: Medium` et `failOnWarning: true` : aucune alerte Medium ou plus. Ce plan ne publie pas de rapport détaillé, donc pas de tableau d’alertes pour ce run.

### Reproduction

Dans un dossier privé (ne pas publier les requêtes ni leurs paramètres) :

```bash
gh run download 50910910758 -n zap-reports -D rapports
cd rapports && sha256sum api-scan.json full-scan.json
jq -r '.site[].alerts[] | [.pluginid,.name,.riskdesc,.count] | @tsv' full-scan.json api-scan.json
jq -r '.site[].alerts[] | select(.pluginid=="100001") | .instances[] | [.method,(.uri|sub("^https://[^/]+";""))] | @tsv' api-scan.json | sort > zap-html.tsv
```

Comparer `zap-html.tsv` avec la sortie WAF `method uri?args` de la même fenêtre (146 correspondances exactes attendues).

## Historique : analyse du 21 décembre 2026 sur 5121a7a (run 50704621118)

[Run 50704621118](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50704621118), SHA `5121a7a318fe2a7a0e09493289805a2d1f89c7c5`. Mêmes alertes 40025 (4) et 100001 (150), avec les mêmes totaux WAF par méthode, mais sans corrélation requête par requête. Un POST `/assistant/chat` avait été observé pendant l’import OpenAPI. Le filtre `.github/zap/prepare_contract.py` a été ajouté ensuite. Empreintes de ce run : `6801eaafd98f94181728d9680cf4ef3fcfc713a4b0364d99db542af1f790655a` (api-scan.json), `864370b47ea283fb57e0dee986792bd512e81788ca5b7fd36bbc196362e57e58` (full-scan.json). Le [run précédent](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50702591693) avait échoué au scan API.
