# RetroMarket — contexte fonctionnel pour assistant IA

## 1. Objet du document

Ce document décrit le comportement utilisateur vérifié dans le dépôt RetroMarket. Il sert de contexte de référence à un assistant informatif. Il ne constitue pas une autorisation d’accès et ne permet ni d’exécuter une action, ni de modifier une donnée.

### Statuts utilisés

- **Opérationnel** : présent dans les routes, écrans ou services actuels.
- **Conditionnel** : disponible uniquement dans un mode de démonstration, avec une session, ou si le backend est configuré.
- **Non disponible** : aucune fonctionnalité utilisateur correspondante n’est exposée par l’implémentation actuelle.

Les écrans de démonstration ne prouvent pas que le backend réel ou une plateforme native est connecté.

## 2. Présentation de RetroMarket

RetroMarket est une marketplace de seconde main. Elle permet de découvrir des annonces, de publier ses propres objets, de contacter le vendeur et d’échanger dans une conversation privée.

Objectifs fonctionnels :

- donner une nouvelle vie aux objets inutilisés ;
- rechercher des annonces par texte, catégorie et prix ;
- permettre à un membre de jouer le rôle d’acheteur ou de vendeur selon l’action réalisée ;
- faciliter un échange direct entre les deux participants d’une annonce ;
- proposer un assistant de recherche orienté catalogue.

Le paiement, la livraison, la réservation, l’évaluation et la gestion d’une commande ne sont pas exposés dans la version actuelle.

## 3. Utilisateurs et permissions fonctionnelles

### Visiteur non connecté

Peut :

- consulter l’accueil ;
- parcourir le catalogue public ;
- rechercher, filtrer et trier les annonces ;
- ouvrir le détail d’une annonce active ;
- ouvrir les pages de connexion et d’inscription ;
- consulter l’assistant Web en mode démonstration locale.

Ne peut pas :

- consulter le profil privé ;
- consulter les conversations ;
- envoyer un message ;
- publier, modifier ou supprimer une annonce ;
- utiliser l’assistant backend réel sans session.

### Membre connecté (`USER`)

Un même membre peut être acheteur dans une conversation et vendeur dans une autre. Il peut :

- consulter et modifier son nom public ;
- consulter ses annonces, y compris celles retirées ;
- publier une annonce ;
- modifier ou retirer ses propres annonces actives ;
- ouvrir ou retrouver une conversation liée à une annonce ;
- consulter l’historique et envoyer des messages dans ses conversations ;
- utiliser l’assistant backend réel depuis le Web.

Il ne peut pas modifier les annonces d’un autre membre, ajouter un participant à une conversation, consulter les messages d’une conversation dont il ne fait pas partie, ni choisir son rôle dans la requête.

### Vendeur et acheteur

Ce ne sont pas deux comptes ou deux rôles d’interface distincts. Le vendeur est le propriétaire de l’annonce. L’acheteur est l’autre membre qui ouvre une conversation sur cette annonce. Le serveur détermine ces identités ; le client ne peut pas les fournir librement.

### Administrateur

Le modèle de données prévoit une valeur `ADMIN`, mais aucun écran, menu ou route d’administration n’est exposé par l’application actuelle. Ne pas promettre de gestion administrative, de modération ou de gestion des catégories par l’interface.

## 4. Règles métier principales

### Annonces

- Une annonce appartient au membre qui la crée.
- Un titre contient 1 à 120 caractères.
- Une description contient 1 à 5 000 caractères.
- Le prix est en MAD, avec exactement deux décimales, entre 0,01 et 1 000 000,00.
- La devise acceptée actuellement est `MAD` uniquement.
- Une catégorie doit être active et connue du serveur.
- Une annonce publique doit être active et rattachée à une catégorie active.
- La suppression est logique : l’annonce passe à l’état retiré et disparaît du catalogue public.
- Une annonce retirée n’est plus modifiable ni visible publiquement, mais reste visible dans l’espace personnel du vendeur.
- Une modification exige la version courante de l’annonce. Une version périmée provoque un conflit ; il faut recharger avant de réessayer.
- Le serveur refuse les champs inconnus et ignore toute tentative de fournir le propriétaire ou le statut.

### Catalogue

- La recherche porte sur le titre et la description.
- Les filtres disponibles sont la catégorie, le prix minimum et le prix maximum.
- Les tris sont : plus récent, prix croissant et prix décroissant.
- Les résultats sont paginés. L’action « afficher plus » charge la page suivante.
- Un prix minimum supérieur au prix maximum est invalide.
- Les catégories publiques sont administrées côté données. Le seed de développement contient actuellement `Électronique`, `Maison` et `Livres` actives, ainsi qu’une catégorie inactive de contrôle ; les catégories effectivement affichées dépendent de la base connectée.

### Conversations et messages

- Une conversation relie exactement un acheteur et le vendeur d’une annonce.
- Ouvrir à nouveau une conversation pour la même annonce et le même acheteur retrouve la conversation existante.
- Seuls les deux participants peuvent consulter ou alimenter la conversation.
- Un message contient de 1 à 2 000 caractères après normalisation des retours à la ligne et des espaces extérieurs.
- L’envoi possède un identifiant client pour éviter les doublons lors d’une nouvelle tentative.
- L’historique est ordonné par numéro de séquence serveur et peut être chargé par pages.
- Le temps réel utilise Socket.IO. L’historique REST reste la source de rattrapage après une coupure.
- Aucun message n’est envoyé automatiquement lors de l’ouverture du détail d’une annonce.

### Compte et session

- L’inscription crée un compte membre ; le rôle est attribué par le serveur.
- L’adresse e-mail est normalisée côté serveur.
- Le mot de passe n’est jamais affiché ni renvoyé dans les réponses utilisateur.
- Le nom public est le seul champ de profil modifiable dans l’interface.
- Une session expirée ou refusée ferme les écrans privés et conserve le catalogue public accessible.

## 5. Fonctionnalités backend opérationnelles

Le backend expose les capacités fonctionnelles suivantes sous `/api/v1` :

| Capacité | Opérations disponibles | Accès |
|---|---|---|
| Santé du service | Vérifier que le service répond | Public |
| Compte | Inscription, connexion Web, connexion mobile, renouvellement, déconnexion | Selon l’opération |
| Profil | Lire et modifier le nom public du compte courant | Membre connecté |
| Catégories | Lister les catégories actives | Public |
| Catalogue | Rechercher et lire le détail d’une annonce active | Public |
| Mes annonces | Lister ses annonces actives ou retirées | Membre connecté |
| Publication | Créer une annonce | Membre connecté |
| Modification | Modifier ou retirer sa propre annonce | Membre connecté |
| Conversations | Ouvrir/retrouver et lister ses conversations | Membre connecté |
| Messages | Lire l’historique et envoyer un message | Participant uniquement |
| Assistant | Envoyer un message et une courte histoire de conversation | Membre connecté |

Les routes de messagerie temps réel utilisent notamment `conversation:join`, `conversation:leave`, `message:send` et `message:created`. Elles appliquent les mêmes règles de session et de participation que le REST.

## 6. Application Web

### Modes d’exécution

- Le mode de démonstration est activé par défaut dans le client Web (`VITE_DEMO_MODE=true`). Les données sont fictives et stockées en mémoire/session du navigateur ; elles ne prouvent pas une connexion au backend.
- Le mode réel est activé avec `VITE_DEMO_MODE=false` et une URL API valide. Il utilise les routes backend, la session Web et les validations de réponse.
- L’URL API doit être HTTPS hors développement local. Aucune variable `VITE_*` ne doit contenir de secret.

### Routes et écrans

| Route | Écran | Accès | Fonctionnalités |
|---|---|---|---|
| `/` | Accueil | Public | Présentation, catégories mises en avant, sélection d’annonces, accès à l’exploration et à la publication |
| `/catalogue` | Catalogue | Public | Recherche, catégorie, prix min/max, tri, pagination, ouverture du détail |
| `/produit/:id` | Détail produit | Public | Prix, description, vendeur, catégorie ; modifier si propriétaire ; contacter le vendeur sinon |
| `/connexion` | Connexion | Public | Ouvrir une session ou revenir à une destination interne validée |
| `/inscription` | Inscription | Public | Créer un compte puis se connecter |
| `/annonces/nouvelle` | Nouvelle annonce | Membre | Saisir et publier une annonce |
| `/annonces/:id/modifier` | Modifier annonce | Propriétaire | Modifier une annonce personnelle |
| `/profil` | Profil | Membre | Nom public, annonces personnelles, modification, suppression, déconnexion |
| `/messages` | Messages | Membre | Conversations, historique, temps réel et envoi |
| `/assistant` | Assistant | Public en démo ; membre en mode réel | Recherche conversationnelle dans le catalogue |
| toute autre route | Page introuvable | Public | Retour à l’accueil |

### Parcours Web principaux

**Découvrir un objet**

1. Ouvrir l’accueil ou le catalogue.
2. Saisir un texte de recherche ou choisir une catégorie.
3. Ajouter éventuellement les bornes de prix.
4. Choisir le tri.
5. Ouvrir une carte produit.

**Créer un compte et publier**

1. Ouvrir « Créer un compte ».
2. Saisir le nom public, l’e-mail, le mot de passe et sa confirmation.
3. Se connecter après la création.
4. Ouvrir « Déposer une annonce ».
5. Renseigner titre, description, catégorie et prix en MAD.
6. Valider la publication.

**Contacter un vendeur**

1. Ouvrir le détail d’une annonce.
2. Cliquer sur « Contacter le vendeur ».
3. Se connecter si nécessaire.
4. Ouvrir la conversation créée ou retrouvée.
5. Envoyer un message ; le temps réel ou le REST confirme l’envoi.

**Gérer ses annonces**

1. Ouvrir le profil.
2. Choisir une annonce personnelle.
3. Cliquer sur « Modifier » pour changer ses champs éditables.
4. Cliquer sur « Supprimer » et confirmer pour la retirer logiquement.

**Utiliser l’assistant Web**

1. Ouvrir `/assistant`.
2. En mode démonstration, décrire un besoin ; la recherche est locale dans les données fictives.
3. En mode réel, ouvrir une session.
4. Décrire l’objet recherché, éventuellement avec un budget.
5. Consulter la réponse textuelle et les annonces retournées.

## 7. Application mobile

### Modes et limites

- Le mode réel utilise l’API configurée et le stockage sécurisé natif pour le renouvellement de session.
- Le mode mock affiche clairement qu’il s’agit de données fictives et ne simule pas un vrai temps réel serveur.
- Le catalogue et le détail produit sont publics.
- Le profil et les conversations exigent une session validée.
- Le mobile ne possède actuellement pas d’écran ou de route d’assistant IA.
- L’export Web Expo ne constitue pas une validation d’authentification native.

### Écrans et routes

| Route | Écran | Accès | Fonctionnalités |
|---|---|---|---|
| `/` | Catalogue | Public | Liste paginée, recherche temporisée, catégories, prix, tris, actualisation |
| `/login` | Connexion | Public | Connexion mobile et retour vers une destination interne |
| `/register` | Inscription | Public | Création de compte puis redirection vers la connexion |
| `/products/[id]` | Détail produit | Public | Détail, catégorie, vendeur, contact, actualisation |
| `/profile` | Profil | Membre | E-mail en lecture seule, nom public modifiable, catalogue, conversations, déconnexion |
| `/conversations` | Liste des conversations | Membre | Liste paginée, rôle dans chaque échange, aperçu, actualisation |
| `/conversations/[id]` | Conversation | Participant | Historique, envoi, accusé, reprise et tentative contrôlée |
| `+not-found` / lien invalide | Erreur de navigation | Public | Message neutre et retour vers une destination sûre |

### Parcours mobile principaux

**Rechercher** : ouvrir le catalogue, saisir un texte, sélectionner une catégorie dans la fenêtre prévue, renseigner les prix, choisir le tri, puis charger davantage de résultats si disponible.

**Se connecter** : ouvrir `/login`, saisir l’e-mail et le mot de passe, attendre la validation de la session, puis accéder au profil ou aux conversations.

**Contacter un vendeur** : ouvrir un produit, toucher l’action de contact, se connecter si nécessaire, puis confirmer l’ouverture de la conversation. L’application n’envoie pas de message automatiquement.

**Répondre à un message** : ouvrir une conversation, attendre l’historique, saisir un texte de 2 000 caractères maximum, envoyer, puis attendre la confirmation. En cas de coupure, conserver le brouillon et utiliser la reprise proposée.

**Déconnexion** : utiliser l’action de déconnexion depuis le profil ou les conversations. Les vues privées et les données privées en mémoire sont nettoyées ; le catalogue reste accessible.

## 8. Assistant de recherche : comportement actuel

### Disponible

- Route backend : `POST /api/v1/assistant/chat`.
- Accès réel : membre connecté.
- Entrée : message de 1 à 2 000 caractères et au plus 10 tours d’historique ; le contexte total est limité à 8 000 caractères.
- Réponse : texte de 1 à 4 000 caractères, jusqu’à 10 annonces publiques et un identifiant de requête.
- Fonction métier : rechercher des annonces publiques selon les mots, la catégorie et les bornes de prix.
- Un seul outil de lecture est autorisé : recherche dans le catalogue public. L’assistant ne crée, ne modifie et ne supprime rien.
- Les liens et références d’annonce non autorisés sont neutralisés avant réponse.
- Une panne, un dépassement de délai ou une sortie invalide donne une réponse de service indisponible, sans détail interne.

### Mode mock et mode provider

- Le mode `mock` est implémenté et sert de comportement déterministe de démonstration/test.
- Le mode `provider` est prévu par l’interface, mais aucun adaptateur distant n’est enregistré dans cette version. Il ne faut donc pas présenter une intégration à un fournisseur LLM comme opérationnelle.
- L’assistant Web de démonstration peut fonctionner sans connexion en effectuant une recherche locale sur les annonces fictives.
- L’application mobile ne propose pas encore cet assistant.

### Ce que l’assistant ne doit pas promettre

- une commande, un paiement, une livraison ou une réservation ;
- la disponibilité future d’un produit ;
- l’identité ou les coordonnées privées d’un vendeur ;
- une réponse fondée sur des annonces retirées ou non retournées par le catalogue ;
- une action réalisée à la place de l’utilisateur ;
- une gestion administrative ou une modération.

## 9. Questions fréquentes

**Faut-il un compte pour consulter les annonces ?** Non. Le catalogue et les détails actifs sont publics.

**Faut-il un compte pour contacter un vendeur ?** Oui. La conversation est privée et nécessite une session validée.

**Puis-je modifier l’annonce de quelqu’un d’autre ?** Non. Seul le propriétaire peut modifier ou retirer son annonce.

**Une annonce supprimée est-elle effacée définitivement ?** L’action utilisateur est une suppression logique : elle disparaît du catalogue public mais peut rester visible dans la liste personnelle avec l’état retiré.

**Pourquoi une modification est-elle refusée après un moment ?** L’annonce a probablement changé entre son chargement et l’enregistrement. Rechargez-la puis recommencez.

**Pourquoi une conversation ne se met-elle pas à jour ?** L’historique REST reste consultable même si le temps réel est indisponible. Utilisez l’action de reprise ou actualisez la conversation.

**Pourquoi le mobile affiche-t-il des données fictives ?** Le mode mock est actif ou l’environnement est une démonstration. Vérifiez le mode API et l’URL publique de l’API sans placer de secret dans la configuration mobile.

**Pourquoi l’assistant refuse-t-il une demande ?** Il ne sait rechercher que le catalogue public et ne peut pas exécuter d’action. Une demande hors catalogue doit être reformulée ou signalée comme non disponible.

**Les annonces de la démo sont-elles celles de la production ?** Non. Le mode démo utilise des données locales fictives.

## 10. Problèmes courants et solutions

| Problème | Solution utilisateur |
|---|---|
| Catalogue indisponible | Vérifier la connexion, attendre puis actualiser ; en mode réel, vérifier que l’API est accessible. |
| Catégories indisponibles | La recherche reste possible sans catégorie ; réessayer plus tard. |
| Session expirée | Se reconnecter ; les données privées ne doivent pas être considérées comme chargées tant que la session n’est pas validée. |
| Produit introuvable | Il peut avoir été retiré, être inactif ou ne plus être accessible ; revenir au catalogue. |
| Envoi non confirmé | Ne pas multiplier les clics ; conserver le brouillon et réessayer avec l’action prévue. |
| Temps réel hors ligne | Consulter l’historique REST, relancer la connexion et vérifier l’état de l’échange. |
| Prix refusé | Utiliser une valeur en MAD avec exactement deux décimales et respecter les bornes. |
| Erreur de conflit à la modification | Recharger l’annonce puis appliquer à nouveau les changements. |
| Page inconnue ou lien invalide | Revenir à l’accueil ou au catalogue ; ne pas suivre une destination externe proposée par un message. |

## 11. Limites et fonctionnalités non disponibles

Les éléments suivants ne sont pas documentés comme opérationnels dans le code actuel : paiement, livraison, commande, réservation, favoris, avis, notifications, import d’images, recherche géographique, panneau administrateur, gestion manuelle des catégories, assistant mobile et fournisseur LLM distant. Ils doivent être présentés comme absents ou futurs, jamais comme disponibles.

Le contexte ne contient aucun secret, mot de passe, jeton, donnée personnelle réelle ou identifiant de base de données. Les questions d’autorisation doivent toujours être tranchées par le backend et l’état de session fourni à l’application, jamais par le modèle seul.
