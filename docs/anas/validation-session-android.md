# Vérification de session Android — 5 décembre 2026

Source auditée : `af0975a2cb29f7b19244cbb87fd4dcf4d799ca40`. Résultats de cette exécution : [preuve expurgée](preuves/session-android-verification.json).

## Résultat observé

ADB installé a été interrogé à deux reprises. Au dernier contrôle : **0 appareil autorisé, 0 unauthorized, 0 offline**, commande terminée avec code 0. Le téléphone précédemment rapporté ne peut donc pas être inspecté aujourd'hui dans cette exécution. Aucun numéro de série n'est conservé. La version installée d'Expo Go ou d'un APK propre reste **inconnue pour cette exécution**.

Le dépôt dispose du lanceur Expo Go, du plugin SecureStore et de son adaptateur natif. Le projet Android généré est absent ; SDK Platform 37 et NDK 27.1.12297006 absents ; Build-Tools 37.0.0 présents ; JAVA_HOME non défini. Cela ne prouve pas l'absence de tout JDK. Aucun build APK, installation, lancement mobile ni accès natif SecureStore n'a été exécuté.

Aucun fichier de configuration effectif mobile/backend n'est présent parmi les `.env*` inspectés, hormis les exemples. Aucune variable EXPO_PUBLIC n'est définie dans ce processus. Aucune écoute n'a été observée sur 3000/8081. Aucune URL d'API de test, aucun certificat et aucun accès depuis l'appareil n'ont été validés.

## Contrôles exécutés

Depuis `mobile/`, `npm run typecheck` : code 0. Jest ciblé : **5 suites, 47 tests réussis, 0 échec**, code 0 : `session-controller`, `session-integration`, `secure-storage`, `storage-deadline`, `authenticated-http`.

| Scénario | Preuve actuelle | Validation sur Android réel |
|---|---|---|
| Connexion | Contrôleur et intégration avec API fictive | Non exécutée |
| Fermeture et relance | Nouveau contrôleur et stockage injecté ; rotation avant accès privé | Non exécutée |
| SecureStore | Appels get/set/delete substitués, erreurs contrôlées ; inspection de l'adaptateur | Non exécutée ; ni chiffrement, ni effacement physique, ni sauvegarde inspectés |
| Expiration/révocation | Refus, nettoyage et renouvellement dans les tests avec doubles | Non exécutée contre l'API réelle |
| Déconnexion en ligne/hors ligne | Nettoyage immédiat et révocation non confirmée dans les tests | Non exécutée ; aucune révocation serveur validée ici |
| Compte A puis B | Tests de réponses tardives et d'écritures sérialisées avec doubles | Non exécutée sur téléphone |

Le refresh seul, avec des métadonnées publiques de version/audience, est destiné à SecureStore par `secureStorage.ts`. Les noms de clés sont séparés entre mock et réel. Cela décrit le code ; les tests Jest substituent le module natif et n'attestent pas son fonctionnement sur l'appareil. L'option `keychainAccessible` ne constitue pas une preuve de garantie Android.

## Débloquer la vérification

1. Rebrancher Android avec un câble de données, déverrouiller et accepter l'autorisation USB. Vérifier localement avec `C:\Users\HP\AppData\Local\Android\Sdk\platform-tools\adb.exe devices -l`. Ne pas publier la sortie contenant le numéro de série.
2. Vérifier le type réellement installé avec `adb shell pm list packages host.exp.exponent`, puis la version d'Expo Go via les informations de l'application sur le téléphone. Un hôte Expo Go ne valide pas les paramètres de livraison d'un APK autonome.
3. Fournir une URL HTTPS de test avec certificat valide et des comptes A/B fictifs préparés par Mohamed. Ne transmettre aucun secret dans cette documentation. Les identifiants sont saisis uniquement dans l'interface ; aucune capture de formulaire rempli ni log HTTP de corps d'authentification. Si le backend est local, utiliser une base isolée dédiée et suivre la configuration USB de `demo-mobile.md`. Ne pas utiliser la base partagée ou de production pour ces essais.
4. Dans `mobile/`, définir `EXPO_PUBLIC_API_MODE=real` et `EXPO_PUBLIC_API_URL` sur cette URL `/api/v1` ; `npm run demo:go -- --localhost` et `adb reverse tcp:8081 tcp:8081`. Uniquement avec un backend local de test disponible sur le PC : ajouter reverse 3000 et l'exception HTTP privée de développement documentée. Aucune désactivation TLS. Relancer Metro après configuration.
5. Connecter A, vérifier son profil, fermer l'hôte de l'application puis relancer **sans effacer ses données**. Attendre la validation serveur et la rotation ; conserver seulement le résultat et les horaires, sans jetons. Cette observation démontre une restauration fonctionnelle ; elle ne prouve pas le chiffrement physique.
6. Attendre l'expiration réelle de l'accès selon la durée renvoyée par le serveur, demander le profil et vérifier un seul renouvellement coordonné. Pour une révocation, révoquer uniquement la session fictive par le mécanisme serveur autorisé, puis vérifier le refus et le nettoyage. Ne pas modifier l'horloge globale ou falsifier une réussite.
7. Déconnecter A en ligne, relancer, vérifier l'absence de restauration ; refaire hors ligne et contrôler l'annonce de révocation non confirmée. Connecter B après rétablissement réseau, vérifier profil/conversations et retour arrière : aucune donnée de A.
8. Pour un APK autonome, installer les prérequis manquants via SDK Manager, configurer un JDK compatible et suivre le build local dans `demo-mobile.md`. Le build et son manifeste final doivent être inspectés séparément d'Expo Go.

Les scripts de campagne serveur utilisent actuellement un chemin Docker Linux absolu dans `backend/scripts/messaging-campaign-helpers.ts`. Ils ne sont pas une commande prête à exécuter telle quelle sous Windows et ne maintiennent pas une API de démonstration après leur nettoyage. Ce point doit être traité avant de les proposer pour provisionner le parcours natif.

Le retour manuel Android antérieur et les campagnes serveur existantes ne sont pas remplacés par ce rapport. Aucun critère de recette n'est promu à « validé sur appareil ».
