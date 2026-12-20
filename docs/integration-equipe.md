# Rassemblement de l'équipe — 19 décembre 2026

Actualisation du 20 décembre : les branches restantes sont toutes dans develop. Voir [la validation du projet commun](validation-projet-commun.md) pour le point d'entrée racine, les corrections de contrats, la CI commune et les résultats actuels. Le présent document reste le relevé daté du rassemblement initial.

## Base et conservation du travail

La base commune examinée est `develop` à `6d30b860b1f2cb30bf9731b32de6bc79cea6ba8a`. Les métadonnées Git locales indiquaient encore `af0975a`, soit 66 commits de retard. Les 27 modifications locales préexistantes ont été comparées au contenu GitHub : elles étaient déjà publiées. Les 49 autres fichiers nécessaires à la synchronisation ont été sauvegardés hors dépôt dans un répertoire temporaire privé, puis actualisés. Aucun `.env` privé n'a été copié sur GitHub.

Les fichiers du projet sont synchronisés ; les opérations locales d'écriture dans `.git` sont bloquées par la politique de cet environnement. La publication passe donc par l'API GitHub, sans réécrire l'historique. Pour remettre ensuite les références locales à jour depuis un terminal utilisateur, conserver les modifications dans un stash de sauvegarde avant un `git pull --ff-only origin develop`. Ne pas appliquer ni supprimer ce stash sans le comparer à la nouvelle branche : son contenu est normalement déjà publié.

## Comparaison des branches avant rassemblement

Les nombres suivants sont relatifs à la base `6d30b860`, pas à une future branche mise à jour.

| Branche | Commits propres / retard | Décision |
|---|---|---|
| `feat/ci_cd` | 0 / 72 | Déjà intégrée dans develop |
| `feature/cd-structured-pipeline` | 0 / 34 | Déjà intégrée |
| `feature/ci-devsecops-structure` | 2 / 39 | CD identique octet pour octet à develop (`68cc6ffb…`) ; conserver la version actuelle |
| `feature/hanane-api-integration` | 0 / 99 | Déjà intégrée |
| `feature/hanane-web` | 0 / 221 | Déjà intégrée |
| `feature/hanane-security-hardening` | 2 / 71 | Reprendre les contrôles d'accusés, erreurs, ordre, reprise, origine locale et couleurs ; combiner avec l'interface récente |
| `feature/retromarket-ai-documentation` | 0 / 3 | Déjà intégrée ; corriger les mentions devenues inexactes sur l'assistant mobile |
| `fix/cd-zap-debug` | 0 / 48 | Déjà intégrée |
| `fix/sonarqube-main-only` | 0 / 53 | Déjà intégrée |
| `production` | 0 / 214 | Branche de livraison ; aucun déploiement demandé |
| `staging` | 3 / 7 | Historique de merge différent, aucun contenu propre ; ne pas importer un état ancien sur develop |

Les parents à conserver pour le rassemblement sont la tête develop, `c5d8e8e` (Hanane) et `c7abbdd3` (CI). Les deux derniers commits CI ne demandent aucune régression du workflow actuel. La PR develop → staging existante n'est pas fusionnée par cette opération.

Les parties anciennes du commit Web qui remplaceraient les workflows récents ne sont pas réintroduites. Le nouveau script de captures proposé sur cette branche n'est pas repris : il désactive le sandbox du navigateur et contient un résumé de tests fixé à l'avance. Les preuves de cette intégration viennent d'exécutions réelles, sans capture artificielle. L'outil de captures déjà présent reste distinct et n'a pas été exécuté ici.

## Interfaces effectivement reliées

| Propriétaire | Contrat commun | Vérification / correction |
|---|---|---|
| Mohamed | Auth Web par cookies + CSRF, auth mobile, catégories, produits, profil, conversations et messages | Les services des deux clients utilisent le même backend et les mêmes données PostgreSQL ; aucune seconde persistance ajoutée |
| Anas | Handshake `auth.accessToken`, join/leave, envoi et événement canonique ; reprise REST | Services mobiles et contrôleurs réels exercés ; `clientMessageId` conservé, refus de C, rotation, changement de compte et reprise vérifiés |
| Hanane | DTO validés, accusés normalisés, pagination et sessions | Contrôles stricts des accusés, séquence contiguë, pagination sans boucle, déduplication par identité serveur ou couple expéditeur/clé ; annulation des résultats obsolètes |
| Abdelilah | Assistant partagé et pipeline multi-applications | Widgets reliés au même service authentifié ; historique borné comme le serveur ; simulation du fournisseur signalée ; workflows existants conservés |

Deux défauts d'assemblage ont été corrigés : une réponse de renouvellement Web du compte A pouvait restaurer une ancienne session après un changement de compte ; une réponse ou un brouillon de l'assistant mobile pouvait survivre à ce changement. Des générations de session, vues isolées et annulations empêchent ces retours tardifs. Les mutations non idempotentes du Web ne sont pas automatiquement rejouées après 401. Les messages admissibles gardent leur identifiant stable.

Le Web ne considère la conversation synchronisée qu'après autorisation et rattrapage contigu. Les événements reçus pendant ce rattrapage sont fusionnés. Une page d'une autre conversation ou deux versions contradictoires d'un message sont refusées. L'interface conserve le brouillon après échec d'envoi. Les boutons d'envoi répétés sont bloqués sans prétendre remplacer l'idempotence serveur.

La palette Web isolée de Hanane est combinée au CSS récent de l'assistant. Les deux assistants sont réinitialisés sur changement de compte et affichent le contenu en texte. Le contexte IA ne prétend plus que l'assistant mobile est absent.

## Tests exécutés

| Contrôle | Résultat observé | Portée |
|---|---|---|
| Installation Web `npm ci --ignore-scripts` | Réussie ; 0 alerte npm à cette installation | Lockfile existant conservé |
| Installation backend `npm ci --ignore-scripts` | Réussie ; Ajv 2020 désormais disponible | Client Prisma généré déjà présent dans l'environnement ; génération à refaire sur une installation neuve |
| Types backend / mobile / Web | Réussis | Web vérifié par son build TypeScript |
| Backend compilé | Réussi | Pas une construction d'image Docker |
| Backend unitaires, contrats et transports avec doubles | 350 tests, 23 fichiers réussis | `backend/vitest.unit.config.ts` ; aucun reset de base existante |
| Mobile | 480 tests, 35 suites réussies sur les sources finales | Jest Expo ; contrôles en mémoire, pas appareil natif |
| Web | 24 tests, 5 fichiers réussis | Vitest + JSDOM ; services simulés dans les tests d'interface ; reprise explicite après échec initial et HTTP de livraison contrôlés |
| Web compilé | Réussi | TypeScript + Vite, CSS réconcilié inclus |
| Export Expo Web hors ligne et sans télémétrie | Réussi | Bundle Web ; pas un APK ni une validation SecureStore |
| Campagnes backend réelles | 27 tests réussis | PostgreSQL 18.3 temporaire + backend partagé |
| Services / contrôleurs mobiles réels | 7 scénarios réussis | Session, catalogue, profil, conversations, sockets, idempotence, reprise, A → B, nettoyage ; stockage injecté mémoire |
| Services Web réels croisés avec le mobile | 6 scénarios réussis | Catalogue commun, messages REST/Socket.IO, égalité des messages canoniques, idempotence, reprise paginée, fournisseur mock explicite, révocation B et refus C |
| Marqueurs de conflit | Aucun dans les fichiers changés | Inspection de la copie de travail |
| Revue statique mobile | 128 fichiers analysés, 17 candidats à revue manuelle, 0 blocage | Ce résultat n'est pas une certification de sécurité ; rapport expurgé actualisé |
| Compose | YAML analysé ; validation complète bloquée par `backend/.env` absent | Moteur Docker également indisponible ; aucune image construite ni stack déclarée démarrée |

Preuve principale : [integration-mobile-locale-2026-12-19T22-22-12-343Z.json](anas/preuves/integration-mobile-locale-2026-12-19T22-22-12-343Z.json). Les sources surveillées n'ont pas changé pendant l'exécution et le cluster temporaire a été nettoyé. Les tentatives précédentes de cette journée restent archivées en échec ; elles ne comptent pas comme validations. Le lanceur a été adapté à l'API de Vitest réellement installée.

Le Web réel est ici exécuté sous Node avec un adaptateur de cookies en mémoire, et non dans un navigateur. Le test vérifie les services de Hanane, pas son interface réelle. Les messages des deux clients sont comparés par identifiant, séquence, expéditeur, contenu et clé idempotente. Le fournisseur IA de la campagne est le mock du backend : aucun appel Gemini, aucune facturation ni publication externe.

## Configuration et limites restantes

Le [README racine](../README.md) rassemble installation, contrats, lancement et commandes de vérification. Les lockfiles des trois applications restent distincts. Le guide Compose applique les migrations avant les clients, corrige l'adresse interne de migration et indique la priorité des variables. Les origines Web/Expo locales sont explicites. Pour les cookies, ouvrir Web et API avec le même nom d'hôte (`localhost` localement), sans mélange avec `127.0.0.1`.

HTTP loopback exige un contexte de développement ou l'option explicite du Compose local. La compilation de livraison garde `VITE_ALLOW_LOCAL_HTTP=false` par défaut et doit recevoir une API HTTPS. Aucun TLS n'est désactivé. Le Compose actuel est un environnement de développement avec rôle propriétaire ; une livraison suit la séparation des rôles de `docs/backend/db-roles.md`.

Audit daté : backend hors dépendances de développement, 0 alerte ; backend complet, 1 alerte faible transitive minimatch (`GHSA-3924-r96c-gp9w`) ; mobile, 22 alertes modérées, aucune élevée/critique, détaillées dans [le rapport npm expurgé](anas/preuves/revue-securite-mobile-audit.json). Aucune migration forcée d'Expo/Jest ni abaissement de seuil n'a été appliqué pour masquer ces résultats. Prévoir un correctif de dépendances séparé, compatible et testé. La tentative d'audit lancée sans npm est conservée explicitement en statut bloqué.

Restent à exécuter : construction et démarrage Compose avec configuration privée locale et moteur Docker prêt ; essai Web réel dans un navigateur contre le backend ; essai mobile natif sur appareil avec SecureStore, relance et réseau ; fournisseur IA distant si autorisé et configuré ; pipeline GitHub du commit publié et éventuels scans externes. Ni le stockage natif, ni le binaire, ni un déploiement ne sont validés par ces tests de services. Le rassemblement du code ne signifie pas que toutes les recettes individuelles sont terminées.
