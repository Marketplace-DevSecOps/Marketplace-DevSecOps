# Démonstration mobile locale — 4 décembre 2026

La cible préparée est **Expo Go compatible SDK 58 sur Android**, avec Metro local. Il s'agit d'une démonstration de développement, pas d'un binaire de livraison. Les scripts ajoutés ne demandent ni EAS, ni paiement, ni publication, ni tunnel externe. Aucun workflow d'Abdelilah, service de Mohamed ou application Web de Hanane n'est modifié.

## Retour manuel Android consigné le 5 décembre 2026

Le téléphone Android est désormais détecté et autorisé par ADB ; Expo Go 58.0.5 a été observé installé. Après lancement depuis son terminal, Anas confirme que connexion, catalogue, détail produit, accès à la conversation et déconnexion se passent bien en mode fictif, en réponse au scénario incluant le retour arrière sans anciennes données privées. Ce résultat est **rapporté par le testeur**, sans observation indépendante de chaque interaction ni preuve de parcours avec l’API réelle. Le [relevé manuel expurgé](preuves/demo-mobile-android-manuel.json) distingue ces éléments.

Les résultats ci-dessous et les rapports automatisés précédents décrivent leur exécution du 4 décembre, avant ce retour manuel ; leurs mentions « non exécuté sur appareil » restent historiques. Cette confirmation ne valide ni le chiffrement/backup natif, ni la restauration après fermeture, ni un APK propre, ni Socket.IO réel, coupure/reprise ou révocation serveur. Aucun nouveau résultat automatisé n’est ajouté.

## État des vérifications

Les résultats machine lisibles sont conservés dans [le précontrôle](preuves/demo-mobile-preflight.json), [la tentative de réinstallation](preuves/demo-mobile-dependances.json) et [le relevé des validations](preuves/demo-mobile-validation.json). Les journaux bruts et identifiants de téléphone ne sont pas publiés.

| Vérification | Résultat et portée |
|---|---|
| Dépendances | Déclarations et modules directs installés conformes au lockfile ; npm et `mobile/package-lock.json` conservés, aucune dépendance ajoutée. Le `npm ci` isolé expire ; reproductibilité d'une installation complète non validée. |
| Types | `npm run typecheck` réussi. |
| Politique de démonstration | 4 tests Node réussis : URL, origine Socket.IO, HTTP local explicite, refus de clés publiques inconnues/identifiants dans l'URL/désactivation TLS. |
| Politique de livraison | 3 tests Node réussis. Le précontrôle réel de livraison reste bloqué, faute de mode réel et d'URL HTTPS explicitement configurés. |
| Parcours automatisé | 25 tests ciblés réussis, dont DEMO-01 qui traverse les vrais écrans et contrôleurs, puis 5 tests de l'adaptateur SecureStore. REST, socket, horloge et stockage sont des doubles explicitement fictifs. |
| Web | Export compilé. Les parcours authentifiés Web restent fermés : SecureStore n'y est pas implémenté. |
| JavaScript Android | Export Hermes compilé avec les modules Android. Ce bundle seul n'est pas un APK et n'a pas été exécuté sur appareil ; aucune cible réelle n'y est configurée. |
| Metro | Endpoint de statut et manifeste Android servis en local, puis processus enfant arrêté et sortie confirmée. Le précontrôle global reste en échec pour l'URL API absente. |
| Android natif | SDK détecté, build-tools 37 présents ; plateforme 37 et NDK 27.1.12297006 manquants. Aucun APK construit. |
| Appareil | Le précontrôle initial du 4 décembre ne voyait aucun appareil. Le 5 décembre, ADB autorisé et Expo Go 58.0.5 ont été observés, puis le testeur a rapporté que le parcours de base mock fonctionne. Voir la [preuve manuelle rapportée](preuves/demo-mobile-android-manuel.json) et sa portée limitée dans la [recette finale](recette-finale.md). |
| API cible et SecureStore natif | URL réelle absente de l'environnement inspecté ; accès depuis le téléphone, certificat cible, stockage natif et parcours réel non exécutés. |
| Livraison | Aucun APK/AAB signé, iOS, installation indépendante d'Expo Go ou publication validés. |

Le moteur Docker est arrêté lors du contrôle actuel : le backend avec PostgreSQL temporaire n'a pas été lancé. La tentative d'installation isolée la plus récente expire après 90 secondes ; le lockfile reste inchangé. Les modules directs déjà installés peuvent être comparés au lockfile sans prétendre à une réinstallation réussie.

Le SDK requis est lu dans `node_modules/react-native/gradle/libs.versions.toml`, pas déduit du seul numéro d'Expo. Windows ne permet pas ici de compiler/tester un simulateur iOS. Les campagnes serveur historiques A/B/C restent documentées séparément ; elles ne prouvent pas l'exécution de cette interface native.

## Installation reproductible

Depuis le terminal Windows :

```powershell
cd 'D:\IRISI\S5\securite app\MARKETPLACE DEVSECOPS\mobile'
node --version
npm --version
npm ci
npm run typecheck
npm run demo:policy:test
npm run test:demo
npm run demo:bundle:android
```

Le projet impose Node `>=24.3.0 <25` ; hôte inspecté : Node 24.18.0, npm 11.16.0. `demo:bundle:android` ne fait que compiler le JavaScript/Hermes dans `.expo/demo-android`, sans signer, installer ou lancer une application. Ne pas lancer npm à la racine dépourvue de `package.json`, ni mélanger yarn/pnpm avec ce lockfile. Un avertissement local npm concernant `http-proxy` appartient à l'environnement ; aucune configuration proxy personnelle n'est copiée dans le dépôt.

`npm run demo:check -- --install` tente une installation dans un répertoire temporaire extérieur au projet, sans toucher aux modules actifs. Les scripts de cycle de vie sont ignorés et la durée est bornée : même un succès de ce contrôle ne remplace pas un `npm ci` normal sur la machine de démonstration. Le hash du lockfile est conservé, pas les journaux d'installation. Ce contrôle échoue explicitement quand l'installation ou la configuration échoue.

## Configuration publique et réseau

Seules quatre variables `EXPO_PUBLIC_*` sont admises par le lanceur : `API_MODE`, `API_URL`, `API_TIMEOUT_MS` et `ALLOW_LOCAL_HTTP`, précédées du préfixe `EXPO_PUBLIC_`. Elles sont intégrées en clair au JavaScript : aucun secret, mot de passe, JWT, clé privée ou identifiant PostgreSQL n'y a sa place. Aucune `.env` réelle n'était présente lors de l'inspection ; le fichier d'exemple ne contient que des valeurs de développement.

Pour une API de test HTTPS existante, remplacer l'hôte d'exemple par celui communiqué par l'équipe :

```powershell
$env:EXPO_PUBLIC_API_MODE='real'
$env:EXPO_PUBLIC_API_URL='https://HOTE-DE-TEST/api/v1'
$env:EXPO_PUBLIC_API_TIMEOUT_MS='15000'
$env:EXPO_PUBLIC_ALLOW_LOCAL_HTTP='false'
npm run demo:check -- --network
npm run demo:go
```

L'hôte ci-dessus est une valeur à remplacer, pas un environnement déployé. Le lanceur refuse URL avec identifiants, query string ou fragment et clés publiques inconnues. Il n'inspecte pas magiquement tous les secrets d'une machine ; ses tests et l'inspection des fichiers de configuration constituent la preuve disponible. Ne jamais définir `NODE_TLS_REJECT_UNAUTHORIZED=0`.

Le REST utilise `/api/v1`. Le transport existant calcule l'origine Socket.IO depuis cette même URL, namespace `/`, chemin `/socket.io`, avec jeton dans `auth.accessToken`, sans jeton dans l'URL. Aucune variable séparée pouvant faire diverger les deux serveurs n'est ajoutée. Un éventuel proxy de l'équipe doit router REST et Socket.IO vers le même backend et supporter WebSocket/polling.

| Plateforme | Adresse de l'API locale | Accès Metro |
|---|---|---|
| Android USB avec reverse | `http://127.0.0.1:3000/api/v1` | Reverse du port 8081 puis `demo:go -- --localhost`. |
| Android émulateur standard | `http://10.0.2.2:3000/api/v1` | Adresse de Metro affichée par Expo ; aucun AVD disponible ici. |
| Android/iPhone sur même Wi-Fi privé | `http://IP-LAN-DU-PC:3000/api/v1` | `demo:go` en LAN ; remplacer par l'adresse privée réelle du PC. |
| Environnement cible | HTTPS avec certificat valide accessible du téléphone | Metro reste local pour cette démonstration. |

HTTP n'est accepté qu'en développement, vers une adresse privée/loopback et avec `EXPO_PUBLIC_ALLOW_LOCAL_HTTP=true`. Le garde de livraison existant le refuse en production. Cette exception ne désactive jamais la validation TLS. L'accès HTTP permis par Expo Go ne prouve pas la politique réseau d'un APK propre.

Ne pas exposer la base PostgreSQL au téléphone. Pour le LAN, le backend de test doit écouter sur l'interface adaptée et le pare-feu privé autoriser les seuls ports nécessaires ; aucune règle de pare-feu n'est modifiée par ces scripts. Un tunnel Metro ne rend pas l'API accessible. Le probe `--network` fait uniquement des lectures depuis Windows et une ouverture/fermeture Engine.IO ; il ne valide ni une session Socket.IO authentifiée, ni le réseau du téléphone.

## Android USB et Expo Go

1. Installer une version d'Expo Go compatible SDK 58. Sur Android, activer les options développeur et le débogage USB ; utiliser un câble de données, puis accepter l'autorisation RSA du PC. Vérifier la liste sans conserver le numéro de série dans un rapport.
2. Depuis le PC, avec `adb` du SDK :

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb devices -l
& $adb reverse tcp:3000 tcp:3000
& $adb reverse tcp:8081 tcp:8081
```

Si la liste est vide, vérifier câble/mode USB/pilote ; si `unauthorized`, accepter la demande sur le téléphone ; si plusieurs appareils, utiliser `adb -s IDENTIFIANT` localement pour chaque commande sans publier cet identifiant. Adapter le chemin SDK si nécessaire.

3. Avec le backend de test réellement démarré sur le PC au port 3000, appliquer les variables :

```powershell
$env:EXPO_PUBLIC_API_MODE='real'
$env:EXPO_PUBLIC_API_URL='http://127.0.0.1:3000/api/v1'
$env:EXPO_PUBLIC_ALLOW_LOCAL_HTTP='true'
npm run demo:go -- --localhost
```

4. Ouvrir dans Expo Go `exp://127.0.0.1:8081`, ou utiliser l'ouverture Android proposée par Expo. Si Metro choisit un autre port, adapter le reverse et l'adresse. Tester depuis le téléphone, pas seulement depuis le navigateur Windows.
5. Après la démonstration, arrêter Metro avec Ctrl+C, puis retirer les deux reverse avec `adb reverse --remove tcp:3000` et `adb reverse --remove tcp:8081`.

En Wi-Fi, utiliser le lancement LAN et une API à l'adresse privée du PC. Ne pas utiliser `localhost` pour joindre le PC sans reverse. iPhone physique/Expo Go : même Wi-Fi et version compatible ; ce parcours n'a pas été exécuté. Aucun compte Expo n'est connecté automatiquement par les scripts.

Pour présenter seulement l'interface avec données fictives :

```powershell
npm run demo:go:mock
# Ou via USB après reverse 8081 :
npm run demo:go:mock -- --localhost
```

Le compte fictif est décrit dans [mobile/README](../../mobile/README.md). La bannière mock reste visible. **Le mode mock REST ne simule pas un serveur Socket.IO** : il ne valide pas un échange entre deux appareils, la révocation ou une reprise serveur. DEMO-01 injecte séparément une fausse socket pour vérifier le parcours automatisé ; cette injection n'est pas livrée dans l'application.

## SecureStore et paramètres de build

SecureStore `~58.0.3` est inclus dans Expo Go SDK 58 sur Android/iOS selon la documentation officielle. Le code garde seulement le refresh dans SecureStore, avec séparation mock/réel et audience liée à l'URL ; accès, messages, profil et brouillons restent en mémoire. Le Web refuse ce stockage au lieu d'enregistrer le jeton ailleurs.

La présence du module et les tests de stockage simulé ne prouvent pas son fonctionnement sur le téléphone. Vérifier réellement : connexion, fermeture/relance avec rotation, erreur contrôlée si stockage indisponible, déconnexion, relance sans ancien compte et changement de compte. Ne pas afficher le contenu de SecureStore pour constituer une preuve. Une modification de l'URL d'API peut invalider la restauration ; se déconnecter avant de changer de cible.

Le plugin `configureAndroidBackup=true` reste présent. Son effet dans un binaire propre ne peut pas être attesté à partir de l'hôte Expo Go ; sauvegarde/restauration Android et stockage iOS restent à tester dans le build concerné. Aucune biométrie, permission sensible ou option debug supplémentaire n'est ajoutée à `app.json`.

Pour construire ensuite un APK local propre, sans cloud :

1. Dans Android Studio/SDK Manager, installer **Android SDK Platform 37**, **Build-Tools 37.0.0**, **NDK 27.1.12297006** et Platform Tools. Le guide Expo recommande **OpenJDK 17** sur Windows ; installer/configurer ce JDK plutôt que le shim Java 26 non configuré constaté. Configurer `JAVA_HOME` vers son répertoire réel, `ANDROID_HOME` vers le SDK et ajouter `platform-tools` au PATH. Vérifier `java -version` et `adb devices`. Ces installations n'ont pas été effectuées ici.
2. Depuis `mobile/`, après `npm ci`, avec une API de test réellement accessible : `npx expo run:android --device`. Expo génère le projet Android absent, demande un identifiant d'application si nécessaire, compile en debug, installe puis démarre Metro. Choisir un identifiant de démonstration appartenant au projet ; ne pas reprendre arbitrairement l'identifiant de livraison.
3. Pour une compilation sans appareil, générer avec `npx expo prebuild --platform android --no-install`, puis exécuter `./android/gradlew.bat -p android assembleDebug`. Le résultat attendu est `android/app/build/outputs/apk/debug/app-debug.apk`. Cette commande n'a pas été exécutée ici et n'est pas une preuve de build réussi.
4. Pour une future livraison, renseigner l'identité/signature propres au projet, utiliser une API HTTPS réelle, exécuter `npm run security:release`, puis vérifier le binaire, ses permissions et sa configuration réseau/debug. Le contrôle source ne remplace pas cette inspection. Aucun fichier de signature, APK signé, build release ou déploiement n'est créé à cette étape.

## Recette réelle à effectuer

Préparer dans la base de test des comptes fictifs A (acheteur), B (vendeur) et une annonce disponible de B, via les services/procédures de Mohamed. Ne pas utiliser une base de production ni recréer un backend. B doit disposer d'un second client réellement connecté ; une probe de protocole ne prouve pas l'interface Web de Hanane.

| Étape | Vérification à conserver sans données privées |
|---|---|
| Connexion A | Succès serveur canonique, pas de bannière mock ; erreur contrôlée si SecureStore refuse l'écriture. |
| Catalogue puis produit | Liste/détail accessibles, titre/prix décimal/devise cohérents ; aucune donnée de compte précédent. |
| Contacter | Une conversation autorisée reçue du serveur, produit/vendeur dérivés du contrat ; pas de faux succès. |
| Échange A/B | Un message dans chaque sens ; comparer `id`, `clientMessageId`, `seq` et contenu confirmé sur les deux clients sans conserver les contenus dans le rapport. |
| Coupure | Couper le réseau, faire émettre B, puis rétablir ; nouvelle autorisation de join, reprise REST depuis le dernier numéro contigu puis pagination par cursor, sans doublon. |
| Accusé perdu | Interrompre après persistance avant accusé ; la reprise du même envoi réutilise son `clientMessageId` et reçoit le même message canonique. |
| Déconnexion | Données privées immédiatement masquées, socket/listeners arrêtés, retour arrière et relance sans anciens messages. Signaler toute révocation non confirmée. |
| Relance/changement de compte | Restauration serveur contrôlée, puis B sans historique privé de A ; SecureStore réellement sollicité, aucun jeton enregistré dans les preuves. |

La recette mobile de base a depuis été rapportée réussie sur Android, en mode mock. Ces étapes avec l'API réelle restent **non exécutées sur appareil** faute d'URL de test. Le test Jest DEMO-01 compare l'état fusionné aux trois messages canoniques **du double**, après nouvelle entrée autorisée ; il ne démontre pas une persistance PostgreSQL ou un chiffrement natif.

## Sources officielles consultées

- [Variables publiques Expo](https://docs.expo.dev/guides/environment-variables/) : incorporées en clair dans le bundle.
- [SecureStore SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/) : plateformes, version, limites Expo Go et configuration native.
- [Compilation locale Expo](https://docs.expo.dev/guides/local-app-development/) : génération native, `run:android`, prérequis et distinction debug/release.
- [Environnement Android local Expo](https://docs.expo.dev/get-started/set-up-your-environment/?platform=android&device=physical&mode=development-build&buildEnv=local) : OpenJDK 17, plateforme 37, débogage USB et sélection de l'appareil. Seule la partie locale est retenue ; aucune commande EAS n'est utilisée.
