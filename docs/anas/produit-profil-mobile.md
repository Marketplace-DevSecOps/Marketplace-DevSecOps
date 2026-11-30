# Détail produit et profil mobile

Étape du 30 novembre 2026, limitée au mobile et à sa documentation. Les instructions applicables, le cahier Anas, les services et les contrats existants ont été relus. Aucune dépendance, application tierce ni route serveur n'est ajoutée.

## Contrats et disponibilité

Lecture du serveur distant à 11d34f90de3ba35d3374e912b47a3762915f59bc : OpenAPI, DTO, schémas utilisateurs, contrôleur et service users. GET/PATCH /users/me sont implémentés ; le PATCH accepte uniquement displayName. Le nom est nettoyé aux extrémités, contient 1 à 50 points de code Unicode et aucun caractère de contrôle. Le schéma mobile réutilise la même règle que l'inscription, avec rejet strict des champs supplémentaires.

GET /products/:id demeure prévu, sans route implémentée. Son ProductDto public contient titre, description, prix en chaîne, devise, categoryId, vendeur public et dates. Il n'a ni image ni état de publication. Une annonce inconnue et une annonce retirée renvoient le même 404 : le client ne peut pas distinguer ces deux cas. Les catégories utilisent le service existant GET /categories, réponse bornée { items }.

La disponibilité serveur ci-dessus est un constat de lecture. Aucun appel à une API réelle, essai sur appareil ou validation de révocation serveur n'a été réalisé pour cette étape.

## Détail public

La route valide l'UUID et les paramètres avant de monter le détail. Le service et le hook vérifient le DTO et la correspondance de l'identifiant avant affichage. Une requête obsolète est annulée et ses résultats sont ignorés après changement de produit, démontage ou remplacement du service. Le rechargement masque l'ancienne annonce pendant la vérification ; un 404 retire aussi l'ancien contenu visible.

L'écran affiche titre, description textuelle, prix décimal exact suivi de MAD, catégorie résolue depuis la liste publique et nom public du vendeur. La description reste une chaîne dans AppText/Text, y compris si elle contient des balises. Aucun HTML, WebView, script, URL de description ou média distant n'est exécuté ou chargé.

Les états couvrent chargement, indisponibilité, refus d'accès, réponse invalide et erreur réseau, avec reprise explicite. Le 404 affiche « absent ou retiré du catalogue », sans prétendre connaître l'état interne de publication. Un échec des catégories possède sa propre reprise et conserve le produit valide ; une référence absente de la liste publique possède un libellé de secours explicite. Les délais Retry-After sont respectés sans relance à l'expiration.

Lors de cette étape initiale, Contacter était désactivé. L'étape suivante raccorde désormais le [contact et la liste des conversations](conversations-mobile.md) : connexion puis retour au produit pour le visiteur, POST limité à productId pour une session validée et blocage sur sa propre annonce. Aucun message n'est envoyé automatiquement. Les services réels restant absents, la validation de ce parcours reste en simulation ; l'autorisation demeure obligatoire côté serveur.

## Profil courant et modification

Le groupe authentifié conserve sa garde de session. L'écran contrôle aussi l'état de session avant de rendre une identité ou un éditeur. Le courriel de la session validée est affiché comme texte en lecture seule ; un échec de GET ne produit pas de faux résultat de lecture du profil.

GET /users/me charge le nom public courant. Les réponses sont validées et doivent appartenir à la même identité que la session. Les champs serveur additionnels comme role et createdAt sont retirés par le schéma de réponse existant. L'interface ne propose qu'un champ Nom public. Courriel, rôle, propriétaire, identifiant, statut et dates ne sont pas modifiables ni inclus dans le PATCH.

La soumission utilise uniquement { displayName }, validé et nettoyé selon le contrat. Un garde regroupe les soumissions concurrentes, y compris celles du clavier avant le rendu du bouton bloqué. Un succès est annoncé uniquement après une réponse valide appartenant au compte courant et contenant le nom demandé. Une réponse invalide ou un refus ne peut pas afficher un succès.

Une erreur de modification conserve exactement la saisie non sensible du nom et associe les erreurs de validation au champ. Le résultat d'un timeout, d'une erreur réseau ou d'une réponse invalide peut être indéterminé : le serveur peut avoir enregistré avant la perte de réponse. L'écran propose Recharger le profil pour relire le serveur sans rejouer le PATCH ni effacer la saisie. Une nouvelle mutation exige une action explicite. Le client HTTP conserve sa politique existante : au plus une reprise GET privée admissible après renouvellement ; aucun PATCH automatique.

Le délai serveur bloque lecture et modification jusqu'à l'échéance, sans appel automatique. Un refus ou un DTO incohérent lors de la lecture masque le profil reçu et son éditeur. La déconnexion reste accessible même lorsque le profil est indisponible.

Le nom affiché dans le profil vient du service users ; le contexte d'authentification garde son identité de session. Les lectures suivantes du profil et le renouvellement normal récupèrent la valeur serveur. Aucun profil ni brouillon n'est persisté sur disque ou journalisé.

## Changement de compte et déconnexion

Le contrôleur du profil s'enregistre dans registerPrivateCleanup. Une invalidation de session efface synchroniquement le profil, le brouillon, les erreurs et la confirmation, puis annule l'opération active et invalide sa génération. Le composant de profil est aussi identifié par génération de session et identifiant utilisateur. Une ancienne lecture ou mutation ne peut donc pas remplir le profil du compte B, même si son transport ignore l'annulation.

Un renouvellement de jeton du même compte conserve la saisie en cours. La déconnexion et le changement de compte la suppriment. Les anciennes vues privées restent soumises aux gardes et au nettoyage de navigation existants. Les données publiques d'annonce restent publiques.

Le bouton de déconnexion réutilise le service de session et son nettoyage immédiat. Si la révocation distante n'est pas confirmée hors ligne, SessionNotice le signale ; aucune identité ni saisie privée ne reste affichée. Un résultat mock ne valide pas la révocation sur un serveur réel.

## Organisation

| Fichier mobile | Responsabilité |
|---|---|
| app/(public)/products/[id].tsx | Validation du lien et montage du détail. |
| src/features/products/ProductDetail.tsx | Rendu texte, catégorie, états, action de contact et accès à la déconnexion. |
| src/features/products/useProduct.ts | Lecture publique, validation, annulation et génération de ressource. |
| app/(authenticated)/profile.tsx | Branchement du profil authentifié. |
| src/features/profile/CurrentProfile.tsx | Éditeur unique, messages accessibles et abonnement au nettoyage privé. |
| src/features/profile/profileController.ts | Lecture, mutation explicite, brouillon et isolation des comptes. |
| src/hooks/useRetryRemaining.ts | Compte à rebours commun sans appel réseau automatique. |

Les composants Screen, AppText, FormField, ActionButton, ErrorState, LoadingState, LogoutButton et les services existants sont réutilisés. La [documentation Text de React Native](https://reactnative.dev/docs/text) et [useSyncExternalStore de React](https://react.dev/reference/react/useSyncExternalStore) ont été consultées pour le rendu et l'abonnement aux données.

## Vérifications et limites

Les nouveaux tests couvrent les deux écrans, description contenant des balises affichée comme texte, prix exact, catégorie manquante/en erreur, produit absent/retiré, refus, réponse malformée, ancienne réponse, contact désactivé, validation du nom, champs interdits, double soumission, erreur et résultat indéterminé du PATCH, relecture sans perte de saisie, quotas, rotation du même compte, nettoyage, déconnexion hors ligne et compte A remplacé par B pendant GET et PATCH.

Vérifications exécutées depuis mobile/ : npm run typecheck réussit ; npm test réussit avec 300 tests dans 22 suites, dont 47 nouveaux tests (13 détail produit, 21 contrôleur du profil, 13 interface du profil) ; npm run export:web -- --max-workers 2 réussit avec 1004 modules et Expo en mode hors ligne. Les scénarios de navigation existants sont actualisés pour les écrans devenus fonctionnels. Les contrôles d'encodage, d'espaces finaux et de 70 liens documentaires locaux réussissent.

Les tests utilisent des identités et produits fictifs, des doubles de session et des adaptateurs réseau simulés. Ils ne prouvent pas l'autorisation serveur, la révocation réelle ni le comportement natif de SecureStore ou d'un lecteur d'écran.
