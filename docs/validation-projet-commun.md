# Validation du projet commun — 20 décembre 2026

## Suivi de la publication commune

Le [run du correctif Linux](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50650116427), sur `3ebeb5a`, valide désormais l'intégration commune, les trois suites applicatives, les constructions et les scans des trois images. **La CI globale reste en échec sur Sonar** : 77,15 % de couverture du nouveau code, fiabilité C et sécurité E avant les corrections suivantes. Les neuf constats Web/DAST sont corrigés dans le code et testés localement ; leur fermeture Sonar reste à constater. Six constats AWS demandent une décision ou une revue fondée sur des preuves : voir la [liste précise pour Mohamed et Abdelilah](sonar-integration-2026-12-20.md). Les choix d'infrastructure n'ont pas été masqués par des exclusions.

L'intégration est publiée sur `develop` au commit `508e78fcf03173e4ba62efaa0d2fff628e6b1ce0`, en conservant les ajouts AWS reçus jusqu'à `57813cb`. Le commit de documentation suivant `65e1220` est également conservé.

Le [premier run commun](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/actions/runs/50648831706) prouve : 1 248 tests backend réussis et 2 ignorés, tests Web/mobile réussis, analyses de dépendances et secrets réussies, ainsi que Terraform/Trivy réussis. Checkov conserve son mode non bloquant explicite. Le job d'intégration s'est arrêté au démarrage du PostgreSQL temporaire sous Linux, avant tout scénario ; Sonar et la construction des images ont ensuite été annulés par l'arrivée du commit suivant. Ce run ne valide donc pas la CI globale.

Le cluster temporaire est maintenant configuré sans socket Unix : tous ses clients utilisent déjà TCP sur `127.0.0.1`, avec les mêmes exigences SCRAM. Cela supprime la dépendance au répertoire de sockets choisi lors de la compilation du paquet Linux. La [documentation PostgreSQL 16](https://www.postgresql.org/docs/16/runtime-config-connection.html#GUC-UNIX-SOCKET-DIRECTORIES) précise la signification de cette valeur vide. La validation Linux et le verdict Sonar doivent être constatés sur le run de correction, sans les déduire d'un succès Windows.

La [campagne réelle après correction](anas/preuves/integration-mobile-locale-2026-12-20T16-21-50-342Z.json) passe sous Windows avec PostgreSQL 18.3 : 27 tests serveur, 7 cas mobiles, 6 cas Web-mobile et l'initialisation des catégories. Sources surveillées inchangées et nettoyage réussi. Elle utilise toujours un stockage mobile injecté et un transport de cookies Node, sans valider SecureStore ni le navigateur natif.

## Ce qui est rassemblé

Base inspectée : `develop` au commit `29524e5b63e3d1f76f73a49360d0dde8a0477383`, copie locale propre avant intervention. Les dix branches de travail/correctifs comparées à develop ne possèdent plus aucun commit propre : CI/CD, Web, durcissement Web, intégration API et documentation IA sont déjà dans cet historique. La branche Web phase 1 de Hanane est également intégrée. Les branches staging/production restent des branches de livraison ; aucune publication ni fusion vers elles n'est effectuée ici.

Pendant la vérification, neuf commits supplémentaires sont arrivés jusqu'à `9dfdd83e2156a8e56e3d51169ab2d703df6a1d65` : infrastructure AWS, déploiement Web/backend et multiplicateur de quotas. Ils ont été repris avant publication, avec conservation du multiplicateur normal à 1. Le facteur 50 du staging DAST est une configuration explicite de l'équipe, distincte des limites normales, et n'est pas activé dans la campagne locale. Aucun `terraform apply`, appel AWS ou déploiement n'a été exécuté.

Le commit IaC suivant, `97b616a381a651628531f5b0110713182372c17f`, est également conservé. Le workflow IaC devient réutilisable et est appelé par la CI commune ; ses contrôles Terraform/Trivy participent ainsi au résultat attendu par la CD. Le mode de rapport non bloquant Checkov et les exceptions Trivy reçues de l'équipe restent explicites et ne sont pas assimilés à une validation de production.

Le dépôt garde trois applications avec leurs versions React et leurs lockfiles respectifs. Le nouveau point d'entrée racine fournit les commandes communes, sans ajouter de dépendance ou créer de second backend.

```mermaid
flowchart TD
  CMD[Commandes npm racine] --> WEB[Web de Hanane]
  CMD --> MOB[Mobile Expo d'Anas]
  CMD --> API[Backend commun de Mohamed]
  WEB -->|REST et Socket.IO| API
  MOB -->|REST et Socket.IO| API
  API --> DB[PostgreSQL partagé]
  API --> IA[Assistant serveur d'Abdelilah]
  CI[CI commune et contrôles de sécurité] --> API
  CI --> WEB
  CI --> MOB
```

La messagerie REST et Socket.IO partagent les mêmes services, transactions, permissions, quotas et événements de révocation. Le Web et le mobile utilisent `/api/v1` et le handshake Socket.IO `auth.accessToken` sur `/socket.io`. Le fournisseur IA est choisi uniquement côté serveur : son mode mock est indépendant du mode réel des clients.

## Corrections d'assemblage

| Problème observé | Correction | Vérification |
|---|---|---|
| Commandes dispersées et modes locaux incohérents | `npm run setup`, `configure:local`, `dev`, `stack:up`, `test:integration`, `test:browser` à la racine | `configure:local` exécuté ; quatre fichiers privés ignorés créés, sans afficher leurs valeurs ; commande `npm test` exécutée |
| Base neuve sans catégorie pour créer une annonce | Initialisation locale idempotente des seules catégories publiques ; aucun utilisateur ou mot de passe prédéfini, statuts existants conservés | Refus de production et de cibles distantes testé avant toute écriture ; vérification réelle sur PostgreSQL temporaire |
| Après création, la version propriétaire pouvait disparaître et une édition devenir une nouvelle création | Le mapping Web prend la version canonique de la réponse serveur et son statut ; il ne calcule pas une nouvelle version | Test de régression de `toProduct`, build Web et tests réussis |
| Une annonce publique de son propre compte n'était pas toujours reconnue | Comparaison du vendeur public validé et de l'identité courante | Test du détail sans action Contacter sur sa propre annonce |
| Les nouveaux visuels Web n'étaient pas copiés dans l'image | Copie de `public/` dans le build Docker | Source Docker corrigée, export Vite avec images et test de service statique ; image Docker finale non exécutée ici |
| Une API personnalisée pouvait être bloquée par la CSP du serveur statique | Le build émet `api-config.json` depuis l'URL publique ; le serveur utilise cette même origine REST/WebSocket | Test du serveur réel avec origine HTTPS personnalisée et refus d'une configuration invalide |
| Le serveur Expo froid omettait TypeScript et les types React pourtant vérifiés au démarrage | Reclassification des deux dépendances existantes en dépendances nécessaires à l'exécution du serveur Expo ; versions conservées, lock recalculé hors ligne | Inspection du prérequis de la CLI Expo installée ; cohérence des lockfiles et types contrôlée |
| Le répertoire de travail Expo appartenait à root malgré `USER node` | Droit d'écriture limité au répertoire de travail pour l'utilisateur node | Inspection Docker ; exécution en conteneur non validée ici |
| Le test croisé supposait que le prochain événement reçu correspondait à son envoi | Attente filtrée sur conversation et `clientMessageId`, puis comparaison complète au message canonique | Nouvelle campagne réelle des services réussie |
| Contrôle Sonar bloquant | Tests utiles sur réponse IA invalide, JSON encadré, refus fournisseur et configuration ; remplacement du parseur à regex coûteuse par préfixes/suffixes ; tests du vrai composant de conversation avec doubles de transport | 14 tests d'adaptateur IA sans appel distant ; tests Web de fusion, accusé, quota, déconnexion ; couverture locale Web améliorée |
| Contrôles CI isolés par application | Job obligatoire `integration` après les trois suites, utilisant les vrais services et une base PostgreSQL temporaire ; artifact expurgé | YAML contrôlé et commande exécutée localement ; exécution GitHub du nouveau job à vérifier |
| Le nouveau déploiement AWS pouvait précéder la fin de la CI commune | Garde obligatoire sur la réussite du workflow CI du même SHA, du même dépôt et de la branche staging ; échec, annulation, absence ou API indisponible bloquent le déploiement | Quatre tests hors ligne du garde-fou ; aucun déploiement réel |
| Marque BOM devant le shebang du script cloud-init | Suppression du BOM pour que le script rendu commence par `#!/bin/bash` | Inspection des octets du template ; pas de lancement EC2 |

Les tests d'interaction ajoutés vérifient événement avant accusé, refus 429 avec conservation du brouillon et de la clé, double soumission, fusion pendant une reprise paginée et suppression de la vue privée lors d'une déconnexion serveur. Ces tests utilisent des doubles explicites et ne remplacent pas les campagnes serveur réelles.

## Installation et lancement communs

```powershell
npm run setup
npm run configure:local
npm run dev
```

Le dernier lancement exige un moteur Docker joignable. Il démarre les bases, applique les migrations puis lance le backend, le Web et Expo. `npm run stack:up` prépare les trois services en conteneurs de développement. `npm run stack:down` les arrête sans supprimer le volume de développement. Aucune de ces commandes ne déploie ou publie le projet.

Les configurations existantes sont préservées. Sur une installation neuve, les fichiers créés sont `.env`, `backend/.env`, `web/.env.local` et `mobile/.env.local`. Les secrets sont générés aléatoirement, restent dans les fichiers ignorés et ne sont pas affichés. Les valeurs publiques des deux clients désignent la même API locale. Si une configuration existante désigne un autre environnement, la comparer au guide avant de lancer le projet ; le script ne la remplace pas silencieusement.

Le mode client par défaut de cette configuration commune est réel. L'assistant local est `ASSISTANT_MODE=mock` et les deux clients le signalent. L'adaptateur Gemini existe et ses requêtes sont testées avec un transport fictif ; aucun appel fournisseur distant ni dépense n'est effectué par cette validation.

Le contrat Web actuel exige le même nom d'hôte pour la page et les cookies API : pour une livraison, prévoir un proxy partagé HTTPS vers `/api/v1` et `/socket.io`, ou le même hôte sur des ports autorisés. Un domaine API distinct demande une adaptation du contrat CSRF ; elle n'est ni inventée ni déclarée validée ici.

Sous Windows, ouvrir Web et API avec le même nom d'hôte, `localhost`, pour les cookies Secure/HttpOnly/CSRF. L'exception HTTP est limitée au développement local. Une livraison réelle utilise HTTPS, sans désactiver TLS. La CSP est dérivée de l'URL utilisée au build. Le Compose reste un environnement de développement : le déploiement utilise les rôles limités décrits dans `docs/backend/db-roles.md`.

Pour un Android USB réellement visible avec ADB, rediriger les deux ports avant d'ouvrir l'URL Expo locale :

```powershell
adb devices -l
adb reverse tcp:3000 tcp:3000
adb reverse tcp:8081 tcp:8081
```

Ces commandes constituent une procédure, pas une preuve de test natif. Ne pas remplacer l'URL par une adresse Docker interne sur le téléphone. Voir `mobile/README.md` pour le type de build et SecureStore.

## Résultats réellement obtenus

| Vérification | Résultat | Limite |
|---|---|---|
| Comparaison des branches | Toutes les branches de travail présentes dans develop | Ne prouve pas le fonctionnement des interfaces |
| Types backend/mobile et build backend | Réussis | Pas un test natif |
| Installation commune `npm run setup` | Réussie sur les trois lockfiles, client Prisma régénéré | Alertes datées : 1 faible backend, 0 Web, 22 modérées mobile ; aucun `audit fix --force` |
| Qualité backend `npm run lint` | Réussie | Pas un scanner de binaire |
| Backend unitaires/contrats/transports avec doubles | 376 tests, 26 fichiers réussis après intégration des derniers quotas | Pas la suite complète avec base dans cette commande |
| Mobile Jest Expo | 480 tests, 35 suites réussis | Stockage et interfaces testés sous Jest, sans téléphone |
| Web build et Vitest | 65 tests, 7 fichiers réussis après correction des navigations | JSDOM et doubles pour les parcours d'interface |
| Couverture Web locale | 84,96 % des lignes, 69,70 % des branches | Mesure locale globale Web, distincte de la couverture du nouveau code Sonar |
| Campagne réelle commune | 27 tests serveur, 7 scénarios de services/contrôleurs mobiles et 6 scénarios Web-mobile réussis | PostgreSQL 18.3 temporaire ; transport cookies Web adapté en mémoire sous Node |
| Interface Web dans Edge | Lancement tenté, Edge se ferme avant le premier scénario | Aucun des six parcours navigateur n'est validé ; sandbox conservé, aucun contournement |
| Android | ADB renvoie une liste vide dans cet environnement | Pas de test natif, pas de validation SecureStore ou APK |
| Docker Compose | Configuration validée avec les fichiers privés locaux | Moteur démarré, mais accès au pipe refusé depuis cet environnement ; stack non exécutée ici |
| CI du commit initial `29524e5` | Tests, builds, SCA, secrets et scans des trois images réussis ; Sonar échoué | Couverture du nouveau code 79,9 %, seuil conservé à 80 % ; le résultat du nouveau commit ne doit pas être présumé |

Preuves réelles : les rapports `docs/anas/preuves/integration-mobile-locale-2026-12-20T*.json` distinguent chaque cas. La tentative navigateur conserve son statut d'échec/blocage et son nettoyage ; elle ne devient pas une validation d'interface. Les rapports ne conservent ni mots de passe, ni jetons, ni identifiants de compte/appareil, ni contenus de messages, ni assertions brutes. Les snapshots et rapports bruts du navigateur restent temporaires et sont supprimés.

Le [rapport final des services réels](anas/preuves/integration-mobile-locale-2026-12-20T16-02-04-363Z.json) a été exécuté après réception de l'infrastructure et des quotas. Il contient aussi `PROJECT-BOOTSTRAP-01` : initialisation répétée sans doublon, conservation d'une catégorie inactive et absence de création de compte. Sources surveillées inchangées pendant le test ; cluster et fichiers temporaires nettoyés. Le [résumé de validation](anas/preuves/projet-commun-2026-12-20.json) conserve les distinctions entre tests réels, doubles et blocages.

## CI/CD et limites de livraison

Le nouveau job commun installe chaque application depuis son propre lockfile et utilise PostgreSQL 16 isolé sur Ubuntu 24.04. Le binaire PostgreSQL est configurable via `MARKETPLACE_PG_BIN`. `MARKETPLACE_VALIDATION_REPORT_DIR` permet au runner CI de déposer uniquement le nouveau rapport dans son espace temporaire, avant upload expurgé. Aucune base d'équipe existante n'est réinitialisée.

Le job Sonar installe désormais les dépendances de types des trois applications ; les propriétés de portée devenues sans effet ont été retirées, sans réduire le périmètre existant, les seuils, ni désactiver un contrôle. La correction du parseur IA et l'amélioration de couverture doivent encore être constatées par Sonar sur le commit publié.

La CI construit et scanne les images des trois applications. L'image Expo est un serveur de développement, pas un APK. La CD historique reste conditionnée à une CI réussie et aux branches staging/production ; elle construit, teste par DAST puis publie le backend. Le nouveau workflow AWS reçu de l'équipe prévoit Web, backend, proxy, smoke test et DAST ; son job de déploiement dépend désormais aussi de `ci-gate`, qui attend la CI du SHA exact. La modification reste du code de pipeline : rien n'est déclenché sur AWS par cette intervention. Aucun store mobile ni service payant n'est utilisé.

Restent à valider dans une session Windows disposant des accès : `npm run dev` avec Docker, puis `npm run test:browser` avec Edge. Pour le mobile : appareil visible, connexion, restauration après relance, SecureStore natif, échanges, coupure/reprise, déconnexion et passage A → B. L'existence du code et les tests de services ne valent pas preuve de ces tests physiques. Le rassemblement du code est réalisé ; ces validations matérielles restent bloquées dans cet environnement.
