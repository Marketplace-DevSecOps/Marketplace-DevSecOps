# RetroMarket Web · validation locale du 21 décembre 2026

La refonte porte sur le client Web. Les captures de référence avant refonte correspondent à 581d4da. Les tests ci-dessous concernent les changements locaux de la branche de travail feature/final-deliverables. Aucun déploiement.

## Résultats

| Vérification | Résultat | Périmètre |
|---|---|---|
| npm run lint et npm run build dans web | Réussis | ESLint, TypeScript et compilation Vite |
| npm test -- --maxWorkers=2 dans web | 107/107, 10 fichiers | Tests Web, dont retour de recherche, affichage du mot de passe et lanceur unique |
| group-3-public et group-4-security | 3/3 | Edge local sur le port 5174, navigation, filtres, saisies non fiables, accès sans session, mot de passe masqué |
| Interface compilée avec API réelle | 8/8 | shared-project.spec.ts, Edge, cookies, comptes, annonces, messagerie, coupure réseau, assistant simulé |
| Services Web | 6/6 | shared-backend.test.ts |
| Contrôles backend ciblés | 27/27 | Sécurité et messagerie, base jetable |
| Vérifications de largeur | 70/70 | Sept routes à dix largeurs. Aucun défilement horizontal du document et aucune image terminée en erreur au moment du contrôle |

## Parcours et mesures

Le mode démonstration a été lancé dans web avec VITE_DEMO_MODE=true et Vite lié à 127.0.0.1:5174. Utiliser npm run dev -- --port 5174 --strictPort si le serveur est arrêté. Le mode démo dispose de données fictives. Le catalogue est accessible sans compte.

Les largeurs de la campagne Edge sont 320, 360, 390, 430, 768, 940, 960, 1024, 1366 et 1440 pixels CSS. Les routes contrôlées sont l’accueil, le catalogue, la connexion, l’inscription, la fiche p1, l’assistant et une adresse introuvable. Le profil connecté a aussi été examiné à 320, 390, 768, 960 et 1366 pixels.

| Première carte, distance depuis le haut de la fenêtre | Avant | Après |
|---|---:|---:|
| Accueil 390 × 844 | 1 826 px | 767 px |
| Catalogue 390 × 844 | 738 px | 345 px |
| Accueil 1 366 × 820 | 1 499 px | 696 px |
| Catalogue 1 366 × 820 | 646 px | 435 px |

Le parcours de démonstration a vérifié la recherche « vélo », le retour avec requête, le prix minimum, la réinitialisation des filtres, la catégorie Maison, le retour au bon produit après inscription, le vendeur de la conversation, l’envoi simulé, la création, la modification et la suppression d’une annonce, la déconnexion et la suggestion Livres. La saisie abcd1234 donne une aide de 8 caractères sur 12 à l’inscription. Les boutons de visibilité agissent séparément. Le refus de connexion réelle reste générique.

## Conditions et limites

La campagne complète avec API locale a utilisé le lanceur backend/scripts/validate-mobile-local.mjs --team --browser avec une copie temporaire adaptée au démarrage et à l’arrêt de PostgreSQL 16 dans Docker. Les exécutables natifs PostgreSQL étaient absents. Le port de la base était aléatoire et limité à la boucle locale. Le conteneur et les fichiers temporaires ont été retirés. Un premier passage avait révélé une ambiguïté entre le bouton de visibilité et le champ de confirmation. Les contrôles ont maintenant des noms distincts et les huit scénarios sont passés sur la campagne finale.

Non exécutés dans cette validation : stockage S3 réel, fournisseur Gemini réel, environnement de staging, navigateur Safari, appareils natifs et audit complet par lecteur d’écran. Le pilote PostgreSQL a émis un avertissement de dépréciation sur les requêtes simultanées avec le même client. Aucun résultat de CI distante n’est déduit des tests locaux.
