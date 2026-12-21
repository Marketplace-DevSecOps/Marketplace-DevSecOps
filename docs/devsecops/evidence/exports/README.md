# Exports de preuves AWS — 21 décembre 2026

Export en lecture seule du 2026-12-21 16:12:40 UTC, compte <compte-aws>. Données brutes conservées hors Git (.agents/), seules les synthèses anonymisées sont versionnées.

Toutes les commandes sont des lectures (describe, get, list, Logs Insights, s3 cp vers le poste). Aucune ressource AWS n’a été modifiée. Avant versionnement, chaque fichier a été passé au crible d’une expression régulière (identifiants de compte à 12 chiffres, IPv4, adresses électroniques, clés AKIA/ASIA, jetons ghp_ et JWT).

| Export | Contenu |
|---|---|
| [aws-config.md](aws-config.md) | Conformité des huit règles AWS Config |
| [cloudwatch-alarms.md](cloudwatch-alarms.md) | Historique des quinze alarmes marketplace-staging sur 3 jours |
| [cloudtrail-denials.md](cloudtrail-denials.md) | Refus d’API CloudTrail avant/après le filtre CIS 4.1 |
| [waf.md](waf.md) | Compteurs et échantillons du web ACL CloudFront |
| [s3-evidence.md](s3-evidence.md) | Inventaire du compartiment de preuves et synthèses par commit |
| [../monitoring/a1-late-check.md](../monitoring/a1-late-check.md) | Vérification différée de l’alarme après application du filtre |
