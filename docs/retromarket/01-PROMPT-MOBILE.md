# RetroMarket · Brief d’implémentation mobile pour Codex 6.1 Sol

Copie ce document entier dans Codex à la racine de Marketplace-DevSecOps. Le brief est autonome. L’équipe Web appliquera la même identité séparément.

## Mission

Prends en charge la refonte complète de l’interface mobile Expo de RetroMarket, place de marché francophone de seconde main au Maroc. Implémente dans le dépôt, lance les validations disponibles et livre les captures avant/après. Je veux ouvrir l’application et reconnaître RetroMarket dès le premier écran, trouver une annonce en quelques secondes puis écrire au vendeur sans perdre le contexte. Utilise le vouvoiement. Préserve le français, les accents, les prix MAD, la confidentialité et les parcours existants.

Travaille uniquement dans mobile/, y compris ses tests, ressources et documents. Respecte les consignes du dépôt et les modifications locales. Vérifie git status, la branche de travail et le diff avant de toucher aux fichiers. Ne modifie ni Web, ni API, ni infrastructure, ni workflows, ni verrou à la racine. Ne publie rien, ne déploie rien, ne fusionne rien. Aucun secret, compte réel, appel payant ou donnée privée dans les captures. Utilise les modes de développement prévus. Ne contourne aucun contrôle de release pour lancer le mock.

Base inspectée côté équipe Web au commit 581d4da. Vérifie les éventuels écarts de ta branche. Expo 58, React Native 0.88, Expo Router avec routes typées, TypeScript, React 19, Safe Area, SecureStore, Zod, Socket.IO. Commence par app/_layout.tsx, les deux groupes de routes, src/navigation, src/theme/theme.ts, src/components et src/features. Identifie les contrôleurs et services dont les vues dépendent et lis les tests correspondants. Conserve les contrats, clés de pagination, abonnements, délais de reprise, messages d’erreur importants et protections de navigation. Exécute la tâche jusqu’au résultat utilisable. Évite les changements de dépendances sans utilité démontrée.

## Identité commune à reproduire

Direction artistique **Le marché imprimé**. Imagine une revue indépendante de brocante contemporaine à Casablanca. Du papier ivoire, une encre presque noire, des photos nettes, une étiquette vermillon et une typographie expressive. Le caractère vient du dessin des lettres, du cadrage des objets et du rythme de la grille. Laisse les photos des vendeurs intactes. Évite le sépia, les dégradés multicolores, les effets de verre, le grain derrière les textes, les contours épais systématiques et les rangées de badges. Aucun chiffre de popularité, promotion, distance, avis, paiement sécurisé ou statut de vendeur inventé.

- Nom exact **RetroMarket**, deux capitales R et M, un seul mot. Signature ponctuelle « Les objets changent de mains. » Réserve-la à un accueil éditorial ou à un écran de bienvenue déjà existant. Ne crée pas de tunnel d’introduction.
- Signe propriétaire à dessiner en vectoriel. Sur un carré de 32 unités, silhouette d’étiquette avec coins gauche arrondis, pointe à droite passant par (21,3), (30,12), (30,20), (21,29), petit trou circulaire centré (24,16) de rayon 2. À gauche, un R gras crème avec jambe oblique. Fond vermillon. Déclinaison monochrome. Le trou est une découpe. Conserve les tracés sources et génère les PNG aux densités requises si nécessaire. Tester à 24, 32 et 48. Icône adaptative avec marges sûres et fond opaque approprié. Écran de lancement sobre sans attente artificielle.
- Logotype horizontal, signe 32, espace 8, RetroMarket en Fraunces 800 encre, interlettrage −0,6 à 26 unités. Un seul libellé accessible pour l’ensemble. Adapter app.json pour le nom visible et les assets. Garder slug, scheme secure-marketplace, identifiants, liens, plugins de sécurité et clés de stockage existants. Rechercher les anciennes marques dans les textes visibles sans renommer les constantes ou protocoles.
- Palette contractuelle ci-dessous. Définis les rôles dans src/theme/theme.ts et emploie-les partout, y compris dans les stacks, les champs et les modales.

| Rôle | Couleur | Usage |
|---|---|---|
| papier | #FAF6ED | fond des écrans |
| surface | #FFFEFA | formulaires, feuilles et bulles reçues |
| encre | #231E1A | textes, icônes, prix, onglet actif |
| secondaire | #655D54 | métadonnées et indications |
| vermillon | #B93820 | action principale avec texte blanc, signe |
| pressé | #912A18 | appui sur l’action principale |
| pin | #145548 | succès, focus, liens soulignés |
| sauge | #E0EEE6 | fond de confirmation |
| safran | #F6CD62 | accent éditorial avec texte encre |
| filet | #D9D0C2 | séparations décoratives |
| contour | #817568 | délimitation utile des champs |
| erreur | #A62235 | erreurs avec texte et icône |

- Fraunces 700/800 pour marque et titres éditoriaux, DM Sans 400/500/700 pour interface, prix et chiffres. Fournir localement des fontes sous licence compatible et leur licence. Charger au démarrage avec repli immédiat et sans dépendance au réseau. Privilégier les graisses statiques réellement utilisées. Si la fonte est indisponible, signaler le repli. Tailles et interlignes initiaux en unités logiques 32/38 titre principal, 24/30 section, 20/26 prix de fiche, 17/22 prix de carte, 16/24 corps et saisie, 14/20 métadonnées, 12/16 exceptionnellement pour légende. Supporter le zoom système sans hauteur de texte figée.
- Espacements 4, 8, 12, 16, 20, 24, 32, 48. Marges 16 sur téléphone, 24 dès 600. Rayons 8 champs, 12 photos et boutons, 20 haut de feuille. Pilules réservées aux filtres et statuts courts. Bouton principal de 52 de haut minimum. Zones tactiles d’au moins 48 × 48, même pour fermer, effacer et revenir. Icônes tracées à 2 unités sur grille 24, extrémités arrondies, famille cohérente, aucun emoji de navigation.
- Utilise une seule action dominante par vue. Appui perceptible en 100 ms, transitions 180 à 240 ms, arrêt des animations décoratives en mouvement réduit. N’anime pas la mise en page pendant la saisie. Aucun carrousel automatique. Ombre faible réservée aux couches qui flottent.

## Composition attendue et comportements

### 1. Explorer · app/(public)/index.tsx et features/catalogue

À 390 × 844 hors encoche, viser une barre de marque de 56, une recherche de 48, une ligne de filtres de 44 à 48, un titre de section avec tri puis les deux premières photos avant environ 270 unités du haut en régime normal. Le bandeau de simulation et l’agrandissement du texte peuvent augmenter cette hauteur. La première rangée doit rester exploitable. Aucun grand bloc publicitaire avant le catalogue.

Navigation basse à trois destinations Explorer, Messages, Profil, libellé et icône, ligne active courte couleur vermillon. Utiliser les destinations existantes /, /conversations et /profile, conserver le garde de session et le retour attendu pour un visiteur. Garder Se connecter et Créer un compte accessibles. Ne pas empiler des écrans identiques à chaque appui. Masquer la barre dans le fil de discussion, les formulaires et les vues de détail si elle concurrence le retour natif. Gérer SafeArea et Retour Android. Un accès assistant identifiable dans la barre supérieure remplace le bouton qui flotte sur le contenu, avec accès équivalent depuis les autres vues utiles.

Recherche « Que cherchez-vous ? », libellé accessible persistant, effacement en un geste, temporisation existante, 100 caractères selon le validateur. Afficher Filtres avec nombre réel de critères, catégorie active et tri. Placer prix min/max et choix avancés dans une feuille accessible qui se ferme via bouton et Retour. Respecter les états brouillon/appliqué du contrôleur. Si application immédiate, nommer le bouton « Voir les annonces » et éviter une seconde requête. Réinitialiser doit réellement tout réinitialiser. Ne pas afficher un total global si le serveur retourne seulement une page. Maintenir la recherche si les catégories échouent. Conserver résultats et défilement au retour de fiche.

FlatList virtualisée, 2 colonnes à 390 avec gouttière 12 et cartes de 173, une colonne si largeur ou texte l’exigent, 3 sur tablette si l’espace le permet. Préserver les clés stables et la position quand le nombre de colonnes change. Images 4:5 sur carte, prix lisible suivi du titre sur deux lignes en taille normale, vendeur secondaire. Exemple « 1 250,50 MAD » pour une valeur correspondante. Ne jamais arrondir une annonce à l’entier inférieur. Libellé accessible complet, toute la carte ouvre le détail. Sans photo ou après erreur, dessiner une étiquette discrète sur papier avec « Photo indisponible ». Réserver l’espace pendant le chargement. Ne jamais affecter une fausse photo à une vraie annonce. Conserver safeImageUrls, validation des identifiants et safeLink. Ne pas ajouter de cœur ou panier sans fonctionnalité.

### 2. Fiche produit · products/[id], ProductDetail, ProductImages, ContactSeller

Galerie manuelle en tête, image entière accessible, compteur 1/3 seulement si plusieurs, alternative aux gestes, retour visible et contrasté. Puis titre, prix, catégorie, description avec retours à la ligne et nom public. Fixer « Contacter le vendeur » au-dessus de la zone sûre, avec marge équivalente dans le contenu déroulant. Invité → connexion et retour validé. Propriétaire → « C’est votre annonce » sans contact avec soi-même. Acheteur → ouvrir la bonne conversation une seule fois, jamais d’envoi automatique. Préserver la distinction entre indisponibilité, lien incorrect, accès refusé, attente, échec de catégorie et résultat d’ouverture incertain. Donner accès aux conversations avant toute nouvelle tentative incertaine.

### 3. Connexion et inscription · AccountForm, FormField, KeyboardPage

Un seul titre de tâche, « Créer mon compte » ou « Se connecter ». Marque compacte. Champs à étiquette permanente, saisie 16 minimum, fond surface, aide et erreur près du champ. Ordre nom public, adresse e-mail, mot de passe, confirmation en inscription. Clavier, gestionnaire de mots de passe, remplissage et action Suivant adaptés. Afficher/masquer avec libellé changeant et valeur conservée. Faire défiler vers la première erreur, restaurer le focus, annoncer l’erreur sans lire le secret. Aucune suppression des espaces d’un mot de passe.

- Inscription de 12 à 128 caractères Unicode selon le contrat existant. Pour abcd1234 afficher « Mot de passe trop court. Vous avez saisi 8 caractères sur les 12 requis. » À la soumission « Le mot de passe doit contenir au moins 12 caractères. » Gérer le singulier. Prévoir 11, 12, 128, 129 et caractères hors BMP. Confirmation différente → « Les mots de passe ne correspondent pas. » Ne pas introduire de règle arbitraire de complexité.
- Connexion réelle de 1 à 128 caractères. Ne pas bloquer un ancien mot de passe de 8 caractères avec la règle d’inscription. Un refus d’identifiants donne « Adresse e-mail ou mot de passe incorrect. » Distinguer service indisponible, délai de nouvelle tentative, stockage indisponible et session expirée. Ne jamais révéler si une adresse existe.
- Pendant l’envoi, libellé d’attente et protection contre le double appui. Le clavier ne doit couvrir ni erreur ni validation. Conserver la destination sûre au passage entre connexion et inscription.

### 4. Profil · CurrentProfile et SessionNotice

Afficher initiale issue du nom, nom public et adresse e-mail privée en lecture seule. Une action Modifier ouvre la saisie, avec Enregistrer et Annuler. État inchangé désactivé, erreur de sauvegarde récupérable, confirmation discrète annoncée. Garder le rechargement et la déconnexion accessibles, sans placer une action destructive près de la sauvegarde. Conserver l’information exacte en cas de révocation ou d’effacement non confirmé. Fermer les vues privées si nécessaire. Ne jamais réafficher les données du dernier compte après déconnexion.

### 5. Messages · ConversationsList, Conversation, ConversationTransport

Ligne de conversation avec interlocuteur, référence de l’annonce si fournie, dernière ligne et heure uniquement si les données existent. Ne jamais inventer de pastille non lue ou de présence. En vue vide, proposer « Explorer les annonces ». Conserver la pagination et le retour sûr depuis un lien profond.

Fil avec en-tête concis, propre message pin et texte blanc, message reçu surface et texte encre, heure lisible. Composer multiligne au-dessus du clavier et de l’encoche. Préserver les limites et brouillons existants. Distinguer envoi en cours, échec, résultat incertain et refus d’accès. Réessayer un même envoi avec sa clé client d’origine. Ne pas auto-renvoyer. Maintenir la récupération, l’actualisation manuelle et les contrôles d’accès. Pendant une coupure, expliquer « Connexion interrompue. » Puis annoncer la synchronisation uniquement après récupération effective. Si la personne lit l’historique, ne pas la ramener de force en bas. Proposer un accès aux nouveaux messages. Ne pas déduire la présence du vendeur de l’état de la socket.

### 6. Assistant RetroMarket, écrans de secours et états transversaux

Remplacer le panneau flottant fixe de 350 × 500 par une feuille adaptée au clavier ou une vue plein écran sur petit format. En-tête, fermeture de 48, historique, saisie et envoi. Au retour restaurer le focus et le contexte. Invité guidé vers la connexion si requise. Références produits accessibles vers la fiche validée. Conserver l’annulation en cours, le nettoyage au changement de compte et la distinction entre simulation et fournisseur réel. Aucun appel payant pour tester. Ne jamais couvrir la saisie d’un autre écran.

Prévoir des composants communs pour chargement, première visite sans résultats, recherche vide, hors connexion, 429 avec délai réel, erreur réessayable, accès refusé, lien invalide et page inconnue. Garder ServiceModeNotice visible en mode mock, y compris quand un autre avertissement s’affiche. Ne pas afficher de chemin privé, trace ou message serveur brut. Proposer une action adaptée « Effacer les filtres », « Réessayer », « Retour au catalogue ». Garder les contenus déjà valides en cas d’échec d’actualisation si la session l’autorise.

### 7. Périmètre produit

Sur la base inspectée, création, édition, retrait, archives et gestion de photos des annonces sont des parcours Web. La refonte mobile vise tous les parcours mobiles existants. Ne pas dessiner d’onglet Vendre inerte ni prétendre à la parité vendeur. Signaler ces écarts dans un backlog distinct. Si ta branche possède déjà ces fonctions, préserver et habiller chaque parcours. Aucune extension d’API implicite.

## Contrôle qualité et livraison

1. Avant modification, documenter la référence avec branche, SHA et état de session. Sur Expo Web à 390 × 844 en mock avec stockage sécurisé indisponible, la première annonce a été mesurée à y = 1 339. Ce chiffre ne décrit pas un téléphone natif. Ne jamais contourner SecureStore pour reproduire une session privée. Vérifier sur simulateur ou téléphone autorisé si disponible.
2. Implémenter d’abord les fondations et la boucle Explorer → fiche → contact → connexion → conversation. Finaliser ensuite profil, assistant, alertes et écrans de secours. Ne pas conserver deux thèmes concurrents. Réutiliser AppText, ActionButton, ActionLink, AsyncState et Screen. Séparer rendu et logique réseau. Vérifier les importations et les licences des nouvelles ressources.
3. Vérifier 320 × 568, 360 × 800, 390 × 844, 430 × 932 et tablette 768 × 1024, paysage et clavier. Capturer au moins Explorer, filtres, fiche avec/sans média, inscription invalide, profil, liste et fil de messages, assistant, erreur et vue vide. Identifier OS, taille, mode et données. Comparer la position de la première carte à contexte égal. Vérifier très longs titres, prix maximal, emojis, noms longs et catégories absentes.
4. Tester VoiceOver et TalkBack si disponibles, ordre de lecture, annonces, focus de modale, agrandissement 200 %, préférence mouvement réduit, contraste texte courant ≥ 4,5:1 et éléments utiles ≥ 3:1. Vérifier le clavier sur petit écran, les cibles de 48, la zone sûre et le dernier élément défilable. Ne pas masquer les alertes de sécurité pour gagner des pixels.
5. Ajouter des tests ciblés avec la bibliothèque existante. Vérifier notamment retour de connexion, mot de passe court, filtres et réinitialisation, image cassée, changement de compte, reconnexion, doublons, reprise, assistant et lien invalide. Éviter les assertions liées au seul style. Conserver les contrôles de sécurité. Tester rapidement chaque bloc, puis lancer une fois depuis mobile/ avec Node 24 compatible et le verrou du dépôt :

~~~sh
npm run typecheck
npm test
npm run test:release
npm run demo:policy:test
npm run security:source
npm run export:web
npm run demo:bundle:android
~~~

Une compilation ne prouve pas un parcours natif. Utiliser les modes prévus par les scripts, sans forcer le mock dans une release. Si un outil manque, inscrire « non exécuté » avec la raison et poursuivre les autres vérifications. Ne jamais actualiser globalement les snapshots pour masquer une régression.

6. Livrer le code dans mobile/, les sources du signe, les licences, un tableau des écrans et des états couverts, les captures expurgées, le détail des tests et les limites sous mobile/docs/retromarket/. Fournir à l’équipe Web les valeurs finales des couleurs, polices, tracés et écarts constatés. Conclure par ce qui a réellement été vérifié sur Android, iOS et Expo Web séparément.

