# Triage DAST de staging

Nouvelle analyse du 21 décembre 2026, avant modification du périmètre. [Run 50704621118](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50704621118), SHA `5121a7a318fe2a7a0e09493289805a2d1f89c7c5`. Les deux scans, les deux contrôles de validité WAF et le contrôle bloquant HIGH ont réussi. Les rapports signalent aussi que ZAP est ancien (10116). Le [run précédent](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50702591693) avait échoué au scan API.

## Reproduction sur pièces

Dans un dossier privé, télécharger l’artefact `zap-reports` ou récupérer les deux JSON sous `<SHA>/zap/` dans le compartiment de preuves staging. Ne pas publier les requêtes ni leurs paramètres.

```bash
gh run download 50704621118 -n zap-reports -D rapports
cd rapports
sha256sum api-scan.json full-scan.json
jq -r '.site[].alerts[] | select((.pluginid|tostring)=="40025") | [.count,.otherinfo] | @tsv' full-scan.json
jq -r '.site[].alerts[] | select((.pluginid|tostring)=="100001") | .instances[] | [.method,.evidence,(.uri|split("?")[0])] | @tsv' api-scan.json | sort | uniq -c
```

Empreintes SHA-256 lues localement, dans le même ordre.

```text
6801eaafd98f94181728d9680cf4ef3fcfc713a4b0364d99db542af1f790655a
864370b47ea283fb57e0dee986792bd512e81788ca5b7fd36bbc196362e57e58
```

- **40025, Proxy Disclosure.** Les quatre observations (origine avec et sans barre finale, `/robots.txt`, `/sitemap.xml`) identifient uniquement CloudFront via les méthodes de sonde indiquées par ZAP. Détection réelle du CDN public déjà explicite dans le nom DNS. Aucune preuve de divulgation de Caddy ou de l’origine privée. Modifier Caddy ne masquerait pas les réponses produites par CloudFront. Vérifier au prochain passage qu’aucun autre composant ne figure dans `otherinfo`.
- **100001, Unexpected Content-Type.** Les 150 réponses HTML sont réelles (137 GET, 11 POST, 2 PATCH). Quatre chemins de sondes de métadonnées hors API ne relèvent pas du contrat JSON. Les 146 autres incluent 58 observations sur `/api/v1/products`, 30 sur les messages d’une conversation et 29 sur les produits du compte. Dans CloudWatch Logs Insights, groupe `aws-waf-logs-marketplace-staging`, région `us-east-1`, sur la fenêtre API ci-dessous, `filter action = "BLOCK" | stats count(*) as n by httpRequest.httpMethod, terminatingRuleId` retourne 137 GET (122 CommonRuleSet, 15 KnownBadInputsRuleSet), 68 POST (52 et 16) et 17 PATCH (14 et 3). Les blocages à la périphérie expliquent vraisemblablement une partie des alertes. La correspondance des totaux GET ne prouve pas une correspondance requête par requête. Les JSON n’indiquent ni code ni en-têtes complets pour ces instances. **Attribution des 146 cas à confirmer.** Au prochain déploiement, comparer dans un espace privé horodatage, méthode, chemin, statut, type MIME et identifiant de requête avec les journaux WAF et Express. Corriger tout retour HTML attribué à Express sur une route JSON et ajouter un test de contrat. Ne pas désactiver les règles WAF.

Aucune dérogation ajoutée à `.github/zap/allowlist.json`. Le mécanisme actuel concerne les HIGH et applique les exceptions par identifiant, sans restriction de chemin. Aucune de ces deux observations ne justifie cette portée.

## Couverture authentifiée et protection du quota

Le scan API a duré de 01:13:06 à 01:19:31 UTC le 21 décembre 2026. Le scan actif a suivi jusqu’à 01:20:53 UTC. Requête exécutée sur la seule fenêtre API dans `/marketplace/staging/app`, région `eu-north-1`.

```text
filter req.url in ["/api/v1/users/me", "/api/v1/users/me/products", "/api/v1/conversations", "/api/v1/assistant/chat"]
| filter ispresent(res.statusCode)
| stats count(*) as n, min(@timestamp) as t by req.url, req.method, res.statusCode
| sort t asc
```

| Méthode et chemin sous /api/v1 | HTTP | Nombre | Première réponse UTC |
|---|---:|---:|---|
| GET /users/me | 200 | 1 | 01:13:45.161 |
| PATCH /users/me | 200 | 94 | 01:13:45.298 |
| POST /conversations | 404 | 5 | 01:13:46.991 |
| POST /assistant/chat | 200 | 1 | 01:13:48.507 |
| POST /conversations | 400 | 110 | 01:13:57.889 |
| GET /conversations | 200 | 18 | 01:14:04.623 |
| PATCH /users/me | 400 | 27 | 01:14:30.856 |

Les 200 sur les routes protégées corroborent l’authentification. La corrélation temporelle ne distingue pas formellement un utilisateur concurrent. Le POST assistant pendant la phase initiale est compatible avec un appel lors de l’import OpenAPI malgré les exclusions du robot et du scanner.

Le workflow prépare désormais une copie du contrat avant import avec `.github/zap/prepare_contract.py`. Le filtre retire uniquement la famille assistant. Le hook borne aussi la règle Authorization à l’origine de staging ([interface du client ZAP](https://raw.githubusercontent.com/zaproxy/zap-api-python/main/src/zapv2/replacer.py)). Validation locale avec `python -B -m unittest discover -s .github/zap -p 'test_*.py'` (11 réussites) puis comparaison structurelle avec le parseur YAML du backend (18 chemins conservés, seule différence attendue, suppression de `/assistant/chat`).

**Nouvelle exécution non exécutée** car réservée au prochain déploiement staging après intégration. Mohamed doit répéter les requêtes sur les deux fenêtres, vérifier zéro appel de ZAP à l’assistant et des 200 protégés, conserver les nouveaux totaux et empreintes, et lever l’incertitude sur les réponses HTML.

Contrôle de compatibilité dans le conteneur ZAP épinglé **non exécuté**. Le téléchargement Docker a échoué à la résolution DNS de ghcr.io. Le paramètre `url` figure dans [le client Python 0.3.2](https://github.com/zaproxy/zap-api-python/blob/0.3.2/src/zapv2/replacer.py), vérifié dans son code source. L’intégration dans l’image exacte reste à confirmer au prochain passage.
