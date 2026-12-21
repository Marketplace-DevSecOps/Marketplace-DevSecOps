# RetroMarket · Refonte mobile

Branche locale `feature/retromarket-mobile` dans la copie de travail `work/RetroMarket-Mobile`. Départ propre au commit `581d4da68433832f837bd4f55ee7dedfa391ecd7`, identique à la référence du brief. La copie d’origine a été laissée intacte. Changements limités à mobile, avec son verrou npm. Le nom affiché est RetroMarket. Le slug, le schéma secure-marketplace, les plugins, la protection des routes et les clés de stockage restent inchangés.

[Identité et contrastes](DESIGN.md) · [Validations](VALIDATION.md) · [Écarts et essais sur appareil](BACKLOG.md)

## Explorer avant et après

| [Avant](captures/avant-explorer-390x844.png) | [Après](captures/apres-explorer-390x844.png) |
|---|---|
| ![Ancien accueil](captures/avant-explorer-390x844.png) | ![Nouvelle grille](captures/apres-explorer-390x844.png) |

Sur Windows, Chromium avec Expo Web en développement, 390 × 844, stockage sécurisé indisponible et annonces fictives. La première rangée commence à **418 px CSS**. La référence de l’équipe était de 1 339 px, soit un gain de 921 px. La mesure locale avant refonte ciblait « Clavier fictif », à 1 485 px, malgré la clé historique firstCard dans [baseline.json](baseline.json). Ce produit arrive après « Souris fictive » dans le tri récent. L’écart de 146 px correspond à une carte de 130 et une séparation de 16. Le même clavier apparaît désormais à 418 px dans la deuxième colonne. Les deux cartes font 173 px, séparées de 12.

La cible de 270 concerne le régime normal. Ici la simulation et les avertissements de stockage restent visibles. Aucune mesure native ne peut en être déduite.

| Fenêtre et capture | Marge gauche | Haut de la première carte | Largeur de carte |
|---|---:|---:|---:|
| [320 × 568](captures/apres-explorer-320x568.png) | 16 | 462 | 288.00 |
| [360 × 800](captures/apres-explorer-360x800.png) | 16 | 438 | 158.00 |
| [390 × 844](captures/apres-explorer-390x844.png) | 16 | 418 | 173.00 |
| [430 × 932](captures/apres-explorer-430x932.png) | 16 | 418 | 193.00 |
| [768 × 1024](captures/apres-explorer-768x1024.png) | 24 | 370 | 232.00 |
| [844 × 390](captures/apres-explorer-844x390.png) | 24 | 370 | 257.33 |

Aucun débordement horizontal du document détecté dans [les six mesures](visual-results.json). À 320 et en paysage, il faut défiler pour lire la première carte en entier.

## Écrans et états

| Parcours | Vérifications | Preuve ou limite |
|---|---|---|
| Explorer | Recherche temporisée à 350 ms, effacement, pagination, absence de résultats, titres longs, prix maximal et retour depuis une fiche | [Vue vide](captures/apres-recherche-vide-390x844.png), tests catalogue et navigation |
| Filtres | Catégorie, min/max, tri, réinitialisation et fermeture sans nouvelle requête | [Feuille](captures/apres-filtres-390x844.png) et [prix incorrect](captures/apres-filtres-invalides-390x844.png) |
| Fiche | Prix décimal, vendeur public, description, contact fixe, absence de média | [Galerie vide](captures/apres-fiche-sans-media-390x844.png) et [description](captures/apres-fiche-description-390x844.png) |
| Galerie | Origine HTTPS, sélection manuelle, panne et remplacement d’image | Tests product-images. Aucune photo dans les deux annonces du mock |
| Contact | Le lien invité contient la bonne fiche dans returnTo. Connexion, propriétaire, ouverture unique et résultat incertain couverts par les tests | [Arrivée sur la connexion](captures/apres-connexion-retour-produit-390x844.png) |
| Authentification | Connexion avec 8 caractères, inscription à 11, 12, 128 et 129 points de code, confirmation, affichage et retour validé | Tests account-form, retromarket et navigation-flows. [La récupération de session bloque le formulaire Web](captures/apres-session-indisponible-390x844.png) |
| Profil | Lecture, modification, annulation, reprise, sauvegarde, déconnexion et isolement des comptes | Tests current-profile et mobile-resilience. Capture privée non exécutée |
| Messages | Liste, état vide, pagination, accès refusé, brouillon, doublons, reprise, nouvelle tentative avec la même clé et nettoyage | Tests conversations-list, conversation-screen, realtime-navigation et demo-journey. Captures privées non exécutées |
| Assistant | Ouverture, fermeture, invitation à se connecter, annulation, limite de contexte et nettoyage par compte | [Assistant invité](captures/apres-assistant-invite-390x844.png) et tests assistant-integration. Aucun appel payant |
| Secours | Lien invalide, contenu indisponible, session refusée, délai de nouvelle tentative et mouvement réduit | [Lien rejeté](captures/apres-lien-invalide-390x844.png) et [mouvement réduit](captures/apres-mouvement-reduit-390x844.png) |

## Reproduire

Depuis mobile avec Node 24, installer les dépendances avec `npm ci`. Utiliser `npm run demo:go:mock -- --localhost --web` pour le catalogue Web de développement. Le mock ne simule pas le serveur Socket.IO. Sur un téléphone autorisé, utiliser `npm run demo:go:mock` avec un client Expo compatible.

Pour refaire les captures sur Windows, arrêter le serveur lancé manuellement puis exécuter `node scripts/retromarket-visual.cjs`. Le script démarre son propre serveur local. Prévoir Chrome et une installation de Playwright résolue par Node ou par la variable PLAYWRIGHT_MODULE. Aucun remplacement de SecureStore. La capture avant est conservée.
