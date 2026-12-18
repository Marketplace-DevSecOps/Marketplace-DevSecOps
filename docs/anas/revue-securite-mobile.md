# Revue de sécurité mobile et messagerie — 3 décembre 2026

Périmètre : cahier Anas, code mobile, transport partagé et preuves de messagerie. Aucun workflow d'Abdelilah, authentification serveur, base ou application Web n'est modifié. La copie Windows n'est pas intégralement synchronisée avec le backend publié ; `develop` a été consulté à `30c98f6df4d4a2e9b94cd585d2275c96a1f190e2`. Ne pas publier les fichiers serveur anciens par-dessus ceux de l'équipe. Une modification préexistante de `backend/src/app/messaging.ts` a été conservée.

## Trois niveaux de preuve

1. **Inspection** : sources, configuration déclarée, lockfile, candidats de secrets, journaux et rapports. Les règles AST sont ciblées ; elles ne constituent pas Semgrep, ESLint complet ou Gitleaks.
2. **Automatisé** : types, tests JS/TS, précontrôle de livraison, audit npm et compilation Web. Les tests de session/SecureStore injectent des doubles ; ils ne mesurent pas le stockage du téléphone. Les campagnes PostgreSQL des étapes précédentes restent datées et liées à leurs sources, sans être recomptées comme exécutées aujourd'hui.
3. **Natif non exécuté** : aucun appareil dans `adb devices -l`, aucun AVD dans `emulator -list-avds`, pas de projet natif généré ni de binaire APK/AAB/IPA fourni. Aucun simulateur iOS sous cet hôte Windows. Aucun certificat cible, sauvegarde, réinstallation, verrouillage, manifeste fusionné, signature ou paramètre debuggable natif n'est déclaré vérifié.

Les résultats et empreintes finaux sont conservés dans [le relevé des contrôles](preuves/revue-securite-mobile-controles.json), [l'analyse source](preuves/revue-securite-mobile-source.json), [l'audit initial](preuves/revue-securite-mobile-audit-avant.json) et [l'audit final](preuves/revue-securite-mobile-audit.json). Les anciens résultats restent historiques quand les empreintes changent.

## Résultats automatisés exécutés

La suite mobile complète réussit **468 tests dans 33 suites**. Après la dernière résolution ws, **50 tests ciblés dans quatre suites** réussissent ; ils recouvrent une partie de la suite complète et ne doivent pas être additionnés comme tests distincts. Les **trois tests Node** de politique de livraison et les **34 tests backend de composant avec doubles** réussissent. Types mobile/backend, lint backend ciblé, analyse source et export Web (1 055 modules) passent leurs contrôles respectifs. L’analyse source conserve 17 candidats fictifs à revoir, et npm audit conserve 20 alertes modérées : ces sorties ne constituent pas une certification de sécurité. Le précontrôle de livraison bloque volontairement cet environnement sans configuration cible.

## Constats et traitements

| Identifiant | Constat observé | Traitement / preuve / limite |
|---|---|---|
| MOB-SEC-01 | Le mode mock pouvait être configuré hors développement | **Corrigé** : readApiConfig refuse mock avec development=false. Test de régression ; mocks conservés pour le développement, jamais présentés comme API réelle |
| MOB-SEC-02 | Aucun précontrôle spécifique de livraison disponible | **Ajouté** : security:release exige mode réel explicite, URL HTTPS /api/v1 sans credentials/query/fragment, interdit opt-in HTTP, désactivation TLS et noms de variables publiques sensibles. Contrôle de process.env seulement, pas un build natif ni un gate CI installé |
| MOB-SEC-03 | Audit initial : 24 alertes npm, dont 1 critique, 3 hautes et 20 modérées | Correctifs compatibles de cross-spawn ; override ciblé ws 8.23.0 pour engine.io-client. Audit final joint ; ne pas confondre nombre d'alertes de paquets et nombre de CVE distinctes |
| MOB-SEC-04 | Alertes glob/minimatch dans l'outillage Expo/Jest | **Restent ouvertes** selon audit final. Ne pas appliquer les suggestions de rétrogradation Expo 52/Socket.IO 4.2 ni imposer minimatch 11 aux parents sans migration compatible. Aucune exception ou acceptation implicite ; revue et échéance à fixer avec Abdelilah |
| MOB-SEC-05 | 17 candidats de secrets dans les mocks/tests | Relecture : jetons et mots de passe fictifs, pas de valeur réelle identifiée dans ces candidats. Rapport sans valeurs ni lignes source. Les motifs sont incomplets : aucune promesse d'absence de secret dans le dépôt/historique ou un binaire |
| MOB-SEC-06 | Rafraîchissement en SecureStore, accès et données privées en mémoire | Audience liée à l'URL API, stockage mock/réel séparé, WHEN_UNLOCKED_THIS_DEVICE_ONLY et erreurs neutres. ConfigureAndroidBackup actif. Tests des échecs/timeouts/écritures tardives ; sauvegarde, effacement OS et Keychain réinstallation non testés |
| MOB-SEC-07 | Pas d'écriture AsyncStorage/localStorage/sessionStorage trouvée dans le code de production inspecté | Historique, brouillons et profil restent en mémoire. Une mémoire JS nettoyée ne garantit pas l'effacement physique ; captures OS et dumps non analysés |
| MOB-SEC-08 | Nettoyage à logout et changement A/B avec générations | Invalidation synchrone des données privées, lectures annulées/infirmées, socket fermée, listeners supprimés, file native sérialisée. Échec d'effacement/révocation signalé ; aucune révocation réelle prouvée par mock |
| MOB-SEC-09 | Pas de console de production ou d'objet Axios brut journalisé trouvé | Erreurs normalisées sans requête, token, corps ou cause brute. Rapports réduits à compteurs/codes/empreintes. Aucun backend de télémétrie mobile ajouté ; logs OS/Expo Go non inspectés |
| MOB-SEC-10 | Permissions sensibles non demandées explicitement dans app.json ou les appels inspectés | Cela ne prouve pas leur absence du manifeste final : plugins et dépendances peuvent ajouter des déclarations. Inspecter manifeste Android fusionné, Info.plist et demandes d'autorisation sur les vrais builds |
| MOB-SEC-11 | Liens entrants et destinations en liste blanche, UUID et paramètres validés | Pas de redirection externe libre ni de WebView/HTML actif trouvé ; les liens Metro sont limités au développement et à son hôte. Tests des liens malformés et du retour après logout ; schéma personnalisé interceptable par une autre application, aucune universal/app link revendiquée |
| MOB-SEC-12 | HTTPS obligatoire en cible ; HTTP privé uniquement avec __DEV__ et opt-in explicite | Tests release=false et précontrôle ; aucune désactivation TLS trouvée dans les sources ciblées. Redirections réseau, ancrages de confiance et certificat déployé non vérifiés |
| MOB-SEC-13 | Pas de profil EAS, APK/AAB/IPA ou environnement cible disponible | Livraison **non validée** : définir identité de paquet, signature, variables et inspection native avec Abdelilah. Compiler Web ne prouve pas un paquet mobile sans debug. Aucun secret de signature demandé ou écrit |

Les sources de production ne comportent pas de secret opérationnel identifié dans le périmètre inspecté. Les fixtures restent fictives et identifiables ; elles peuvent exister dans le graphe de bundle et ne doivent jamais servir d'identifiants de production. La garde de mode n'est pas une analyse des octets du paquet livré.

## Dépendances : décision de remédiation

L’audit final conserve **20 alertes modérées, zéro haute et zéro critique**, contre 24 alertes initiales (20 modérées, trois hautes et une critique). Les deux causes graves corrigées sont cross-spawn **7.1.2** et ws **8.23.0** ; les alertes transitives ne sont pas des CVE supplémentaires. Les alertes modérées ne sont pas acceptées comme exception de livraison.

Versions directes Expo SDK 58 et Socket.IO Client 4.8.4 conservées. `npm audit fix --ignore-scripts` sans force a corrigé cross-spawn dans la branche compatible 7.x ; npm install a résolu l'override **limité à engine.io-client → ws 8.23.0**, sans déplacer les autres ws 7.x corrigés dans une majeure 8. La justification est l'[avis primaire ws](https://github.com/advisories/GHSA-37g9-w4hg-h9qr), qui fixe les versions corrigées par branche, et l'[avis cross-spawn](https://github.com/advisories/GHSA-ghv9-86vm-4v8m). Les tests et l'export sont relancés après résolution du lockfile. Retirer l'override lorsque le parent adopte une plage corrigée, après nouvel audit et vérification.

Les alertes modérées restantes sont consignées, pas masquées par un seuil high. Il n'y a pas de rétrogradation majeure automatique ni d'ajout de bibliothèque de test ou d'analyse. Le registre/npm n'analyse pas les bibliothèques natives du SDK ou l'application signée. L'ancienne copie backend contient des versions différentes : ne pas conclure que le correctif engine.io serveur est absent de GitHub. Cet avis [engine.io serveur](https://github.com/advisories/GHSA-v775-f652-7rv6) concerne le serveur, pas automatiquement engine.io-client ; synchronisation et audit backend restent à coordonner avec Mohamed/Abdelilah.

## Commandes disponibles pour Abdelilah

Depuis mobile, après installation avec npm et le lockfile :

```powershell
npm ci
npm run typecheck
npm test -- --json --outputFile=.expo/security-review-final.raw.json
npm run test:release
npm run security:source
npm run security:audit
npm run export:web
npm run security:release
```

`security:source` utilise TypeScript déjà installé : candidats de secrets + AST (console, stockage ordinaire, debugger, quelques désactivations TLS et appels dynamiques). Échec sur les règles bloquantes, mais un code 0 avec manual_review_required ne vaut pas validation automatique des secrets. `security:audit` interroge npm avec attente bornée, écrit seulement les métadonnées d'avis et retourne un échec si des alertes subsistent ou si l'analyse est bloquée. `security:release` échoue lorsque l'environnement cible manque ; les trois tests de sa politique utilisent uniquement des valeurs fictives. Fournir les variables réelles via l'environnement de build, sans mettre de clé privée dans EXPO_PUBLIC_*.

Dans backend, les scripts réellement existants sont `typecheck`, `lint`, `test:realtime` (doubles, sans DB) et les lanceurs `node --import ./backend/node_modules/tsx/dist/loader.mjs backend/scripts/run-messaging-security.ts` / `node --import ./backend/node_modules/tsx/dist/loader.mjs backend/scripts/run-messaging-interop.ts` depuis la racine (Docker + PostgreSQL isolé). Aucun script de DAST générique ou test sur appareil n'est inventé. Les tests backend ordinaires peuvent réinitialiser leur base de test : ne pas les diriger vers une base existante de développement/production.

Gitleaks et Semgrep ne sont pas disponibles dans le PATH inspecté : ils restent **non exécutés ici**. Abdelilah doit intégrer leurs commandes/configurations réellement retenues et scanner notamment l'historique Git, puis revoir les candidats fictifs sans publier leurs valeurs. Le lint backend ciblé n'est pas un lint mobile ESLint complet. Les sorties brutes Jest sous .expo sont ignorées par Git ; ne transmettre que les rapports expurgés, surtout lors de futurs tests contenant des identifiants réels.

## Actions restant à Abdelilah et à l'équipe

- Définir la migration compatible pour glob/minimatch et une échéance, sans considérer ce rapport comme exception de livraison approuvée.
- Brancher les scripts dans ses gates si retenus ; aucun workflow n'a été modifié par cette revue. Contrôler les variables du vrai build, les éventuels fichiers .env, signature, manifeste/Info.plist et absence de debug.
- Sur Android et iOS : accès au stockage pendant verrouillage, sauvegarde/restauration, réinstallation, perte de SecureStore, logout hors ligne, fermeture forcée et compte A/B. Vérifier permissions et captures/aperçus d'arrière-plan.
- Vérifier le canal HTTPS et ses redirections/certificats sur l'API cible, le paquet signé et les dépendances natives. Les autorisations serveur restent indispensables, même lorsque la navigation cache les écrans privés.
- Relire le [STRIDE actualisé](stride.md) et la [correspondance Tier 1 proposée](tier1-source-et-correspondance.md). Les onze pratiques sont désormais reliées à une source primaire vérifiée ; l'adoption pédagogique et les correspondances restent à confirmer.

Références officielles : [variables publiques Expo](https://docs.expo.dev/guides/environment-variables/), [SecureStore SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/). Leurs propriétés documentées guident l'inspection ; elles ne sont pas des résultats de tests de ce téléphone.
