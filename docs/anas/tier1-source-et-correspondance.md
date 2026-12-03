# Tier 1 — source vérifiée et correspondance proposée

Référence vérifiée le 3 décembre 2026 sur le site de l'éditeur : Luís Prates et Rúben Pereira, **DevSecOps practices and tools**, International Journal of Information Security, volume 24, article 11 (2025), publication en ligne le 5 novembre 2024. DOI : [10.1007/s10207-024-00914-z](https://doi.org/10.1007/s10207-024-00914-z). Voir section 7.1, tableau 7 et conclusion section 8. La source est identifiée et son classement lu ; son adoption comme grille officielle du module reste à confirmer par Abdelilah/l'enseignant. Aucun autre article ni catalogue d'outils n'est utilisé pour reconstruire cette liste.

Les auteurs classent les pratiques selon leur fréquence dans une revue multivocale ; ce classement n'est ni une certification ni un niveau de risque. Les numéros ci-dessous sont des repères locaux, pas des identifiants inventés de la publication. La correspondance au projet est notre analyse, **à confirmer**, pas un résultat scientifique attribué aux auteurs.

| Repère | Pratique Tier 1 de la source, traduction descriptive | Contribution Anas et preuve | Limite / propriétaire de consolidation |
|---|---|---|---|
| T1-01 | Analyse statique de sécurité applicative (SAST) | Inspection et règles AST ciblées, rapport source | Ne remplace pas Semgrep ; outil absent localement ; Abdelilah |
| T1-02 | Analyse dynamique de sécurité applicative (DAST) | Campagnes réelles historiques A/B/C et protocole | Pas de nouvelle campagne dynamique ni test appareil dans cette revue |
| T1-03 | Tests de sécurité automatisés | Session, stockage simulé, liens, HTTPS, mode livraison et transport | Doubles distingués du serveur réel |
| T1-04 | Recherche de vulnérabilités | npm audit et avis GHSA primaires | Photographie datée ; dépendances/outils natifs hors audit npm |
| T1-05 | Surveillance continue | Codes/corrélation et rapports expurgés disponibles | Aucune supervision déployée validée ; Abdelilah/Mohamed |
| T1-06 | Intégration continue | Scripts locaux fournis pour intégration | Aucun workflow changé ni exécution CI attestée ici ; Abdelilah |
| T1-07 | Modélisation des menaces | STRIDE actualisé, frontières et risques résiduels | Ne remplace pas l'acceptation du risque par l'équipe |
| T1-08 | Sécurité prise en compte en amont | Contrats, validation aux frontières, contrôle avant livraison | Application de la démarche partielle, pas une mesure de maturité |
| T1-09 | Collaboration | Contrats et listes pour Hanane, constats pour Mohamed, dossier pour Abdelilah | Fourniture documentaire ; aucune adoption implicite par un tiers |
| T1-10 | Déploiement continu | Précontrôle de configuration fourni | Aucun déploiement/binaire de livraison vérifié ; Abdelilah |
| T1-11 | Revue de code | Revue mobile/messagerie avec constats et preuves | Pas d'approbation indépendante d'un second reviewer |

Statut global : **correspondance à confirmer**. La liste scientifique est désormais sourcée ; une correspondance proposée n'autorise pas à cocher onze pratiques réalisées ou vérifiées. Les preuves détaillées et lacunes sont dans la [revue de sécurité](revue-securite-mobile.md).
