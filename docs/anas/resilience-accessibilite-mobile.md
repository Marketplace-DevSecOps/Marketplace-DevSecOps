# Résilience et accessibilité mobiles — 30 novembre 2026

Périmètre MOB-08/MOB-09 : application Expo existante, services et session partagés. Aucun backend, protocole d'authentification, schéma de base ou dépendance n'est ajouté. Les vérifications d'interaction utilisent Jest Expo et React Native Testing Library sous Windows avec services, stockage, événements système et transport contrôlés. Elles ne constituent pas des essais sur téléphone.

## Corrections

- Le client HTTP termine une attente sur timeout ou annulation même si un adaptateur ignore son signal. Une réponse reçue après l'échéance reste refusée si le système avait suspendu les temporisateurs. Les abonnements et temporisateurs sont retirés. Aucune mutation supplémentaire n'est déclenchée par ce mécanisme.
- Les lectures du catalogue, catégories, produit, profil et conversations sont annulées/infirmées en arrière-plan, puis relues au premier plan. Leurs anciennes réponses ne remplacent pas les nouvelles. Les critères, le brouillon de profil et les erreurs utiles restent disponibles. Le délai 429 est respecté ; un quota sur un produit ou un service n'en bloque pas un autre.
- Une modification de profil interrompue conserve la saisie, affiche un résultat incertain et ne se renvoie pas automatiquement. Une lecture au retour vérifie les données actuelles. Les formulaires de compte effacent leurs mots de passe lors du passage en arrière-plan, sans soumettre à nouveau.
- La conversation invalide la lecture interrompue. En mode réel, la reprise attend une session valide et un nouveau join autorisé, puis utilise le curseur contigu et la pagination REST existants. En mock, seule la relecture REST fictive est effectuée ; aucune connexion ou synchronisation Socket.IO réelle n'est annoncée. Les envois gardent leur identifiant logique pour une reprise explicite.
- Les délais de quota affichés sont recalculés au retour au premier plan. Les listeners AppState, clavier, socket et les lectures sont nettoyés lors de leurs sorties respectives ; la génération de session reste la frontière des données privées.
- Une opération SecureStore bloquée ne maintient plus indéfiniment l'écran de restauration ou la déconnexion : attente limitée à dix secondes par opération, y compris son attente dans la file. La file native reste cependant liée à la fin réelle de l'opération : un ancien write doit précéder l'effacement et l'écriture du compte suivant. Le timeout n'annule pas une opération native. Un effacement non confirmé est signalé ; aucune identité privée n'est rétablie pour le masquer.

## Présentation et clavier

`KeyboardPage` centralise l'évitement du clavier, avec `padding` sur iOS, `height` sur Android et un décalage mesuré depuis la fenêtre pour tenir compte de l'en-tête. Les formulaires restent défilants, le catalogue conserve sa FlatList et la conversation conserve une liste virtualisée avec une zone de saisie défilante distincte, limitée à 55 % de l'espace disponible. Les actions de retour/déconnexion sont placées dans l'en-tête de l'historique. Une action accessible permet de fermer le clavier lorsqu'il est ouvert. Aucun second composant d'évitement n'est imbriqué dans le formulaire de compte.

Les textes et champs autorisent l'agrandissement de police. Les boutons communs ont une largeur et une hauteur minimales de 48 unités ; les liens/actions existants conservent leurs labels. Les erreurs des champs restent reliées à leur saisie et les états sont annoncés via les rôles/régions accessibles existants. La modale des filtres indique son caractère modal aux aides d'accessibilité. La bordure des champs est renforcée. Un test calcule les contrastes des couleurs de texte utilisées avec leurs fonds (au moins 4,5:1) et celui de la bordure des champs (au moins 3:1).

Ces assertions vérifient les propriétés et la structure rendues. Elles ne prouvent pas la position réelle du clavier, la visibilité à 200 %, le comportement des fenêtres natives, ni l'ordre effectivement parcouru par TalkBack/VoiceOver. Ces contrôles restent à exécuter sur les appareils cibles.

## Matrice des vérifications

| Écran ou couche | Scénarios couverts automatiquement | Portée réelle |
|---|---|---|
| Catalogue et filtres | Lecture lente, annulation, résultat ancien, réseau indisponible, timeout, 429, reprise explicite, recherche rapide, pagination et catégories en erreur | Services et événements système simulés ; aucune coupure radio réelle |
| Connexion et inscription | Erreur réseau/timeout, 429, double soumission, mot de passe effacé en arrière-plan, champs non sensibles préservés, retour et reprise explicite | Interactions RNTL ; clavier natif non exécuté |
| Détail produit | Réseau/timeout/429, retour au premier plan, réponse obsolète, autre produit pendant un quota, indisponibilité | DTO et services contrôlés |
| Profil courant | Réseau/timeout/429, brouillon conservé après erreur/interruption, pas de mutation rejouée, refus et changement A/B | Session et services simulés |
| Contact et liste des conversations | Création unique dans l'interface, erreur et reprise, pagination, réseau/timeout/429, lectures obsolètes et changement A/B | L'unicité serveur n'est pas prouvée par ces tests |
| Conversation | Erreurs d'historique réseau/timeout/429 avec brouillon conservé, lecture lente interrompue, retour après join, envoi incertain, fusion/déduplication et reprise contiguë | REST/Socket.IO simulés ; historique comparé aux fixtures autorisées |
| Session, restauration et navigation | Stockage inaccessible/bloqué/tardif, expiration, révocation simulée, déconnexion, changement A/B, routes malformées, reconstitution d'un nouveau contrôleur avec stockage partagé | Relance logique simulée ; aucune fermeture forcée du processus ni SecureStore natif testé |
| Composants communs | Labels, erreurs associées, police adaptable, dimensions minimales, contrastes calculés, événements clavier et retrait des listeners | Pas de capture visuelle native ni de lecteur d'écran |

Les états transitoires de restauration et les routes rejetées utilisent les écrans communs défilants ; aucun appel métier inutile n'est ajouté pour une route invalide. Les protections de navigation restent ergonomiques : l'autorisation serveur demeure indispensable.

## HTTPS et livraison

La configuration réelle exige une URL HTTPS. L'exception HTTP existante nécessite simultanément un build de développement (`__DEV__`), `EXPO_PUBLIC_ALLOW_LOCAL_HTTP=true` et une adresse locale/privée autorisée. Les tests vérifient que localhost, les adresses d'émulateur/LAN et IPv6 restent refusés avec `__DEV__=false`, même avec cette option activée. Aucun mécanisme de désactivation TLS n'a été trouvé dans les sources mobiles de production lors de la recherche ciblée (`rejectUnauthorized`, `NODE_TLS_REJECT_UNAUTHORIZED`, `NSAllowsArbitraryLoads`). Aucun assouplissement natif n'est ajouté.

Aucun fichier d'environnement cible n'est disponible dans ce dossier mobile : aucun certificat de staging/production, éventuelle redirection HTTPS vers HTTP ou paquet natif de livraison n'a été vérifié. Les tests de configuration ne remplacent pas une connexion TLS à l'API déployée. La configuration d'un téléphone et des émulateurs reste décrite dans [client-api-mobile.md](client-api-mobile.md) et le [README mobile](../../mobile/README.md).

## Plateformes et preuves

Hôte : Windows, Node 24.18 et npm 11. Les commandes Android ont réellement été exécutées : `adb devices -l` ne retourne aucun appareil ; `emulator -list-avds` ne retourne aucun AVD ; aucun dossier d'image système Android n'est installé. `emulator -accel-check` retourne le code 1, état d'accélération 6 et demande d'activer/vérifier les fonctionnalités Hyper-V/Windows Hypervisor Platform. L'hôte Windows ne possède pas de simulateur iOS.

Résultats exécutés : `npm test` réussit ses **447 tests dans 32 suites**, sans échec ni test ignoré (35,096 s lors de la dernière exécution complète) ; `npm run typecheck` et `npm run export:web` terminent avec le code 0. L'export contient 1 055 modules et 16 bundles Web. La vérification `git diff --check` réussit également.

Résultats individuels par fichier et empreintes SHA-256 des sources UTF-8 normalisées en LF : [preuve expurgée](preuves/resilience-mobile.json). Les sorties brutes de tests restent hors des preuves publiées : aucun jeton, mot de passe, contenu de conversation ou donnée utilisateur réelle n'est inclus. La campagne serveur A/B/C précédente reste une preuve distincte, décrite dans [campagne-securite-messagerie.md](campagne-securite-messagerie.md) ; elle ne valide pas le client sur appareil.

Non exécutés : application Android/iOS native, interface Web dans un navigateur, radio lente/mode avion réels, clavier et orientation physiques, police système agrandie à l'écran, TalkBack/VoiceOver, fermeture forcée/relance du processus, verrouillage et SecureStore natifs, et parcours contre l'API cible en HTTPS. L'export Web vérifie la compilation ; il n'atteste aucun de ces scénarios.

## Vérification native à terminer

Sur un appareil ou un AVD compatible SDK 58, lancer Metro depuis `mobile/` et utiliser une URL API joignable depuis l'appareil. Le tunnel Metro n'expose pas l'API. Choisir HTTPS pour l'environnement cible ; réserver l'exception HTTP explicite au seul développement local.

Parcourir chaque écran avec police système à 200 %, clavier ouvert et lecteur d'écran ; vérifier saisie, envoi, retour, fermeture du clavier et erreurs. Injecter ensuite réseau lent, coupure, timeout et 429 avec Retry-After sur le serveur de test. Passer en arrière-plan pendant lecture et mutation, revenir, forcer la fermeture, relancer, puis changer de A à B. Vérifier l'absence de données de A, l'absence de soumission automatique, la nouvelle autorisation de room et le rattrapage effectif. Consigner plateforme/version/build, résultats et captures expurgées avant de revendiquer une validation native.

Références : [Expo, clavier](https://docs.expo.dev/guides/keyboard-handling/), [React Native, KeyboardAvoidingView](https://reactnative.dev/docs/keyboardavoidingview), [React Native, accessibilité](https://reactnative.dev/docs/accessibility), [WCAG, contraste texte](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), [WCAG, contraste des composants](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html).
