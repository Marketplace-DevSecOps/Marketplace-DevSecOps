# Suivi des risques Web

Actualisation du 21 décembre 2026 pour [#41](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/issues/41). Les résultats locaux portent sur le client compilé, Express et PostgreSQL jetable. Voir [les preuves détaillées](../../docs/devsecops/evidence/tests/web-parity.md).

| ID | Risque | Impact | Responsable | Action | État |
|---|---|---|---|---|---|
| R-01 | Session, cookies et CSRF | Déconnexion ou perte de la destination | Mohamed | Contrôler aussi les cookies derrière le proxy HTTPS de staging. | Edge local, scénarios 02, 06 et 07 réussis. Attributs Secure, HttpOnly, Strict et chemin vérifiés. Tests CSRF côté serveur. |
| R-02 | Autorisations métier | Accès aux objets d’un tiers | Mohamed | Conserver les contrôles BOLA indépendamment des boutons visibles. | Tests products-bola et messages-bola. Scénario 06, changement de compte sans accès à l’ancienne discussion. |
| R-03 | CORS et en-têtes publics | Mauvaise isolation des origines | Mohamed et Abdelilah | Vérifier la liste des origines autorisées et les en-têtes du prochain déploiement. | Serveur statique testé localement. Vérification distante de cette révision en attente. |
| R-04 | Photos des annonces | Échec du transfert ou média inaccessible | Hanane et Mohamed | Vérifier sur staging le cycle de réservation, transfert, confirmation, affichage et suppression. | Contrat présent. Tests media.test.ts avec transfert simulé. S3 réel non exécuté. |
| R-05 | Compte authentifié dans le navigateur | Parcours de gestion incomplet | Hanane | Maintenir les scénarios Edge 07 et 08 sur données jetables. | Inscription, connexion, rechargement, création, modification, suppression et lecture des annonces retirées vérifiés localement. |
| R-06 | Synchronisation multi-client | Messages perdus ou doublés | Hanane et Anas | Maintenir les scénarios 03 et 04 avec coupure réseau. | Validé entre navigateur et services mobiles réels sur base jetable. Interface native hors périmètre. |
| R-07 | Assistant | Différence de comportement entre simulation et fournisseur | Abdelilah | Valider le fournisseur réel seulement dans un cadre autorisé avec quota défini. | Scénario 05 réussi avec fournisseur simulé. Gemini réel non exécuté. |
| R-08 | Confidentialité des réponses | Cache de contenus privés | Mohamed | Contrôler HSTS et Cache-Control via CloudFront après la prochaine promotion. | Contrôles applicatifs existants. Vérification distante à renouveler. |
| R-09 | Dépendances et analyse statique | Nouvel avis ou régression | Abdelilah et Hanane | Conserver les contrôles CI de chaque révision. | Consulter les résultats de la PR #44. Un résultat antérieur ne valide pas une nouvelle révision. |
| R-10 | Reprise des envois | Doublons après perte de confirmation | Mohamed et Anas | Conserver la même clé pour la reprise du même brouillon. | TEAM-REAL-03 et tests LiveMessages réussis. |
| R-11 | Validation côté serveur | Requête invalide malgré une validation locale | Mohamed | Maintenir les schémas stricts et les tests négatifs du backend. | Validations client alignées sur les contraintes de saisie. La décision d’autorisation reste côté API. |
| R-12 | Données fictives | Confusion avec une preuve réelle | Hanane | Maintenir le bandeau et identifier les pièces de démonstration. | Mode démo distinct. Tests navigateur réalisés avec VITE_DEMO_MODE=false. |
