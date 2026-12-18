# Finalisation du périmètre Anas — 18 décembre 2026

La mission est implémentée et ses contrôles locaux ont été relancés. La recette native et l'interopérabilité des interfaces restent ouvertes. Ce document complète la [recette initiale](recette-finale.md) et ne transforme pas ses critères partiels en critères validés. Les résultats sont dans [la preuve expurgée](preuves/cloture-2026-12-18.json).

## Corrections réalisées

- Les campagnes Docker choisissent désormais un exécutable absolu connu pour Windows ou Linux, sans shell et sans rechercher dans le PATH de l'appelant. Le PATH est limité aux répertoires système et Docker ; les variantes de casse Windows sont supprimées. Six tests contrôlent ces garanties et les échecs.
- Le mot de passe de la base éphémère est généré en mémoire si l'appelant n'en fournit pas. Aucune valeur n'est écrite dans le dépôt ou les preuves.
- Les commandes de campagne chargent explicitement le résolveur TypeScript déjà installé. L'ancien `node ...ts` seul ne résolvait pas l'import `.js` du helper `.ts`.
- `SecureStorageError` est séparée du module natif. Le contrôleur de session reste testable sans charger React Native ; l'adaptateur SecureStore conserve les mêmes opérations et la même erreur publique. Les 47 tests de session ont repassé après ce changement.
- L'opacité des boutons pendant l'appui passe de 0,65 à 0,9 : le contraste calculé blanc/primaire sur fond blanc passe de 3,42 à 6,18. Les 68 tests des quatre groupes d'écrans concernés ont repassé. Il s'agit d'une mesure à partir des couleurs du code, pas d'une mesure du rendu Android.

## Résultats actuels

| Contrôle | Résultat et portée |
|---|---|
| Mobile TypeScript | Réussi |
| Mobile Jest complet | 34 suites, 478 tests réussis ; doubles réseau, stockage et cycle de vie |
| Régression session après modification | 5 suites, 47 tests réussis ; sous-ensemble de la suite, pas 47 validations natives supplémentaires |
| Régression écrans après correction du contraste | 4 suites, 68 tests réussis ; sous-ensemble de la suite complète |
| Politiques réseau et livraison | 7 tests Node réussis |
| Outils backend de campagne | Types et lint ciblé réussis, 6 tests de portabilité réussis, sans base |
| Revue de source mobile | 125 fichiers analysés, 17 candidats dans les seuls tests/mock fictif, 0 blocage ; références identiques à la revue précédente. L'ancien rapport est archivé séparément |
| Export Android Hermes et Web | Réussis avec `EXPO_OFFLINE=1`, `EXPO_NO_TELEMETRY=1`, `EXPO_NO_TELEMETRY_DETACH=1`. Bundles locaux, pas d'APK ni d'essai sur appareil |
| Téléphone | 0 appareil autorisé au dernier relevé ADB ; application installée non inspectable dans cette exécution |
| Docker | Moteur lancé mais accès à son pipe refusé dans le bac à sable ; escalade rejetée par la politique d'autorisation |
| Web de Hanane | Code présent. Installation propre hors ligne échouée (`ENOTCACHED`), tentative réseau échouée ; aucune interface Web réelle exécutée |
| Backend et code client mobile réels | 27 cas serveur et 7 cas clients réussis sur PostgreSQL 18.3 isolé ; [preuve finale](preuves/integration-mobile-locale-2026-12-18T19-18-31-115Z.json). Aucun changement des sources pendant l'essai ; cluster et fichiers privés nettoyés |

L'export initial avait été rejeté par le contrôle automatique à cause d'un possible envoi de métadonnées Expo. Le code CLI installé documente les options hors ligne et de désactivation de télémétrie ; l'export suivant utilise explicitement ces options. Aucun service cloud de build ou publication n'est utilisé.

## Validation réelle reproductible

Une campagne supplémentaire est préparée dans `backend/scripts/validate-mobile-local.mjs`. Elle utilise les binaires PostgreSQL locaux dans les emplacements fixes documentés dans le script, crée son propre cluster avec authentification SCRAM et mot de passe aléatoire, puis emploie le backend partagé. Elle ne réinitialise pas de base existante. Le rapport horodaté indique son résultat réel ; la simple présence du script n'est pas une preuve de succès.

Depuis la racine du dépôt, avec les dépendances backend et mobile installées :

```powershell
node backend/scripts/validate-mobile-local.mjs
```

Pour conserver ensuite l'API isolée disponible pour le téléphone et le Web, ajouter `--serve`. Ce mode n'est atteint qu'après réussite des assertions automatiques ; il affiche uniquement l'URL locale publique, puis attend Ctrl+C pour nettoyer. Créer de nouveaux comptes fictifs depuis les interfaces, publier une annonce depuis le Web et connecter le mobile à l'URL affichée avec un reverse ADB du port correspondant. Aucun mot de passe n'est affiché par le script. Ce mode de maintien du serveur reste à valider avec les deux interfaces.

Le premier essai a expiré avant un résultat exploitable des campagnes ; le deuxième a révélé un import ESM avec chemin Windows brut. Le lanceur convertit maintenant les chemins en URL de fichier avant import. Les rapports horodatés des tentatives restent conservés avec leur statut réel et le nettoyage effectué.

La troisième tentative a passé les 27 cas serveur et les deux premiers cas clients, puis a rencontré un défaut du script de recette : la liste de catégories est une enveloppe `items`, pas un tableau. La quatrième tentative corrige cela et passe les 34 cas. Le démarrage PostgreSQL Windows isole également les handles du serveur enfant pour éviter l'attente de fermeture d'un pipe appartenant à un processus de longue durée. Aucune modification de la persistance métier n'a été nécessaire.

### Matrice actualisée

Les identifiants `MOBILE-REAL-*` ci-dessous désignent les contrôleurs/services de production exécutés dans Node, avec vraie API et vraie base. Ils n'attestent pas l'exécution des écrans Android ni de SecureStore. `SEC-MSG-*` et `INT-MSG-*` sont les 27 cas serveur réexécutés dans la même campagne locale.

| Critère | Preuve nouvelle ou maintenue | Statut et dernière action |
|---|---|---|
| MOB-01 | 478 tests dont formulaires ; inscription réelle des comptes via le service dans la campagne | Réalisé, validation d'interface Android réelle partielle |
| MOB-02 | MOBILE-REAL-01/02/06/07 : login, rotation concurrente, restauration du contrôleur, révocation, A/B et échec injecté de logout | Services validés ; SecureStore, fermeture/relance et expiration réelles sur téléphone à terminer |
| MOB-03 | Tests de navigation et nettoyage réel du contrôleur dans MOBILE-REAL-06 | Réalisé ; liens entrants et retour arrière natifs à observer |
| MOB-04 | MOBILE-REAL-03 : catalogue et détail réels ; tests de pagination/résilience de liste | Service validé sur ces cas ; interface/pagination sur appareil partielle |
| MOB-05 | Catégorie réelle dans MOBILE-REAL-03 ; tests combinés et réponses obsolètes de Jest | Réalisé ; filtres combinés sur appareil/API à observer |
| MOB-06 | MOBILE-REAL-03 : produit et contact persisté ; tests de refus/données invalides | Service validé sur ces cas ; parcours d'écran réel à observer |
| MOB-07 | MOBILE-REAL-03/06 : modification publique, compte courant et nettoyage A/B | Contrôleur/service validés ; mutation en erreur et saisie sur téléphone à observer |
| MOB-08 | 478 tests, MOBILE-REAL-05/07 et quotas serveur SEC-MSG-14/15 | Reprise fonctionnelle réelle validée ; radio, timeout/429 et cycle de vie Android restent ouverts |
| MOB-09 | Correction du contraste, 68 tests d'écrans, minimas tactiles déclarés | Réalisé au niveau du code ; grande police, TalkBack, clavier et rendu natifs à vérifier |
| MSG-01 | MOBILE-REAL-03 : créations concurrentes et liste de C ; SEC-MSG-01 à 03 | Services réels validés ; parcours natif/Web à terminer |
| MSG-02 | MOBILE-REAL-05 : historique canonique ordonné, pagination et comparaison serveur ; INT-MSG-05 | Contrôleur et protocole validés ; rendu natif à terminer |
| MSG-03 | MOBILE-REAL-04 : Socket.IO réel et rejeu REST idempotent/conflit ; SEC-MSG-05/06 et INT-MSG-06 | Client/protocole validés ; interfaces finales à terminer |
| MSG-04 | MOBILE-REAL-04/06 : rooms A/B, C refusé, nettoyage et révocation ; SEC-MSG-04 et 07 à 11 | Client/protocole validés ; session native et UI finale à terminer |
| MSG-05 | MOBILE-REAL-05 : fermeture/réouverture du transport réel, 22 messages manqués, dernier seq 25 sans trou/doublon ; INT-MSG-03/05/06 | Reprise du contrôleur validée ; coupure radio Android et Web réel à terminer |
| MSG-06 | SEC-MSG-12 à 16 réexécutés ; tests de schémas/transport mobiles | Seuils serveur validés ; affichage des refus/429 sur appareil à observer |

Le jeu final du client est comparé au DTO REST canonique et à l'ordre des identifiants en base. Les probes serveur comparent aussi les champs canoniques aux lignes PostgreSQL. L'injection de cycle de vie du client et l'erreur de logout injectée sont explicitement distinguées d'une coupure du réseau de l'appareil.

La campagne vise les 27 cas serveur existants puis les services mobiles réels : authentification/rotation concurrente, restauration du contrôleur avec store mémoire, catalogue/profil, unicité de conversation, refus de C, échanges canoniques, idempotence, reprise paginée et comparaison avec PostgreSQL, déconnexion et basculement A/B. La panne de déconnexion est injectée côté client puis la session serveur est réellement révoquée. **Le store mémoire, le redémarrage du contrôleur et le changement de foreground ne valident ni SecureStore, ni une fermeture de processus Android, ni une coupure radio.** Aucun navigateur Web ne participe à ce script.

Les lanceurs Docker restent une alternative sur une session disposant du moteur :

```powershell
node --import ./backend/node_modules/tsx/dist/loader.mjs backend/scripts/run-messaging-security.ts
node --import ./backend/node_modules/tsx/dist/loader.mjs backend/scripts/run-messaging-interop.ts
```

Ils écrivent les rapports à leurs chemins habituels. Conserver les anciens rapports si une nouvelle campagne doit être comparée à l'historique. Ne jamais utiliser un rapport `blocked` comme preuve d'un succès.

## Recette restant à exécuter avec Anas

Le [guide Android](validation-session-android.md) donne les commandes USB et la configuration sans secrets. Tant que le téléphone n'est pas visible d'ADB, les actions tactiles et observations natives ne peuvent pas être exécutées depuis cet environnement.

1. Connecter et autoriser le téléphone, identifier la version et le type de build réellement ouverts. Démarrer une API dédiée de test et configurer le mobile en mode réel. Saisir les mots de passe fictifs uniquement dans les interfaces.
2. Connecter A, consulter/modifier le profil, parcourir catalogue/filtres/produit et ouvrir une conversation avec B. Vérifier les refus de C. Relever seulement les résultats, identifiants canoniques expurgés et numéros de séquence nécessaires.
3. Fermer puis relancer réellement l'application ; observer la restauration validée serveur et la rotation. Attendre l'expiration effective d'accès ; vérifier le renouvellement. Révoquer la session fictive et vérifier l'arrêt de la socket et l'absence de nouvelle livraison.
4. Ouvrir le Web réel de Hanane en compte B, échanger dans les deux sens et avec plusieurs clients. Couper le réseau du mobile, envoyer depuis B, rétablir le réseau et comparer l'historique autorisé final, sans trou ni doublon.
5. Déconnecter A en ligne puis hors ligne ; vérifier le signalement de révocation non confirmée et le nettoyage. Reconnecter B : profil, messages, brouillons et retour arrière ne doivent pas révéler A.
6. Sur les écrans, contrôler grande police, TalkBack, ordre de lecture, clavier et boutons accessibles. Photographier uniquement les écrans de test expurgés si nécessaire. Contrôler HTTPS avec le certificat de la cible réelle.

## Transmissions précises

**Mohamed :** fournir l'instance API isolée et les comptes de test sans les committer ; conserver la vérification session/participant avant chaque opération et diffusion. Les campagnes utilisent ses services de persistance, sans backend supplémentaire. PostgreSQL local 18 n'est pas une validation implicite de PostgreSQL 16 de livraison.

**Hanane :** le code Web est désormais présent ; l'ancienne mention d'absence décrit l'inspection du 1er décembre. Dans `web/src/app/App.tsx`, vérifier/corriger la déduplication de `addMessage` : la clé idempotente est le couple `senderId + clientMessageId`, pas `clientMessageId` seul entre expéditeurs. La reconnexion recharge une première page `afterSeq=0` ; vérifier le rattrapage automatique de toutes les pages avant d'annoncer l'historique synchronisé. Ne pas confondre socket connectée et entrée autorisée dans la room. Dans `web/src/services/realtime.ts`, le handshake capture le jeton courant ; documenter/tester sa mise à jour après rotation. Ces constats viennent de l'inspection et ne sont pas des exploits reproduits. Le Web n'a pas été réécrit par Anas.

**Abdelilah :** les workflows ne sont pas modifiés. Commandes disponibles : types/Jest et politiques sous `mobile/`, types/lint et `vitest.messaging-tools.config.ts` sous `backend/`, campagnes réelles ci-dessus. L'installation Web échouée, l'absence d'appareil, le blocage du moteur Docker et les limites natives doivent rester visibles. Les exports JS ne remplacent pas la vérification de manifeste, signature, sauvegarde et options d'un APK de livraison. Tier 1 reste « correspondance à confirmer » selon le document source existant.

La soutenance et son secours restent ceux de `recette-finale.md` : démonstration fictive explicitement annoncée si l'intégration réelle est indisponible, preuves serveur datées pour accès interdit/idempotence/reprise/révocation, puis limites. Aucune capture ou vidéo de parcours réel n'est inventée pour fermer un critère.
