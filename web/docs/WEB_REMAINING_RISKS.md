# Risques Web restant à lever

État au 21 décembre 2026. Les tests du client ne remplacent pas les contrôles serveur. Aucun scénario de compte, d’annonce, de message ou d’IA n’a été exécuté avec écriture.

| Risque / dépendance | Statut | Action requise | Responsable | Preuve actuelle |
|---|---|---|---|---|
| Autorisation API par compte et par objet | ACTION REQUISE | Valider avec comptes sandbox que le Backend protège les annonces, profils et conversations d’autres utilisateurs. | Mohamed | SEC_002 prouve seulement la redirection UX sans session. |
| Cookie refresh, flags, rotation et révocation | NON VALIDÉ | Vérifier une session de test autorisée sans exposer de secrets. | Mohamed | Tests unitaires simulés SEC_006, SEC_008, SEC_009. |
| Application serveur de CSRF et CORS | NON VALIDÉ | Inspecter et tester les réponses de l’API de staging avec autorisation. | Mohamed | SEC_007 porte uniquement sur le garde client. |
| Headers du Web publié, TLS/HSTS et cache privé | ACTION REQUISE | Contrôler les vraies réponses HTTPS de l’hébergement. | DevSecOps / Mohamed | SEC_018–020 vérifient seulement le serveur statique local isolé. |
| Journaux et télémétrie sans secrets/données personnelles | NON VALIDÉ | Examiner la configuration et les exemples de logs autorisés. | Mohamed / DevSecOps | Pas d’accès aux logs de déploiement. |
| Validation/scanning upload et autorisation image serveur | ACTION REQUISE | Tester limites, MIME, scan et accès objet sur sandbox média. | Mohamed | SEC_013–015 sont simulés par tests client. |
| ACK, historique et autorisation conversation en direct | ACTION REQUISE | Valider le protocole Socket.IO et les droits sur sandbox, sans écrire hors accord. | Anas | SEC_016–017 sont tests unitaires simulés. |
| Authentification, quotas et données IA | ACTION REQUISE | Fournir sandbox et règles de quota avant d’appeler le service. | Abdelilah | Aucun endpoint IA n’a été appelé. |
| Vulnérabilités npm futures / intégrité supply chain | ACTION REQUISE | Rejouer `npm audit` avant release et vérifier provenance/SBOM au niveau du dépôt/pipeline. | DevSecOps | SEC_021 : zéro vulnérabilité connue à l’instant de l’audit. |

Les captures et détails par contrôle sont dans [`WEB_SECURITY_EVIDENCE.md`](WEB_SECURITY_EVIDENCE.md). Les statuts sont limités à `VALIDÉ RÉELLEMENT`, `SIMULÉ`, `NON VALIDÉ` et `ACTION REQUISE`.
