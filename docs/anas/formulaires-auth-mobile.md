# Formulaires mobiles de compte — réalisation et preuves

Étape du 29 novembre 2026 : inscription et connexion dans `mobile/`, en réutilisant le client HTTP, les services auth et le contrôleur de session. Aucun changement backend ni nouvelle dépendance.

## Contrat utilisé

Le checkout local reste à `7271595` avec les travaux mobile de la session précédente. Le backend distant existe : ses fichiers ont été lus à `f765bff7dbd4ee8b223ad173ba1fb27ce6c9ff43`. Références vérifiées : [auth.schemas.ts](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/f765bff7dbd4ee8b223ad173ba1fb27ce6c9ff43/backend/src/modules/auth/auth.schemas.ts), [auth.controller.ts](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/f765bff7dbd4ee8b223ad173ba1fb27ce6c9ff43/backend/src/modules/auth/auth.controller.ts), [politique de session](https://github.com/Marketplace-DevSecOps/Marketplace-DevSecOps/blob/f765bff7dbd4ee8b223ad173ba1fb27ce6c9ff43/docs/backend/session-policy.md) et catalogue des erreurs.

| Champ | Règle serveur reprise |
|---|---|
| Nom public à l’inscription | Trim, 1 à 50 points de code Unicode, caractères de contrôle refusés ; entrée brute bornée à 200 unités UTF-16. |
| Courriel à l’inscription | Entrée brute ≤ 320, trim et minuscules, format courriel, résultat ≤ 254 caractères. |
| Courriel à la connexion | Entrée brute ≤ 320, trim et minuscules, résultat non vide ≤ 254 ; le serveur ne vérifie pas le format avant de refuser les identifiants. |
| Nouveau mot de passe | 12 à 128 points de code Unicode, borne brute 256 unités UTF-16 ; aucune règle supplémentaire de composition. |
| Mot de passe de connexion | 1 à 128 points de code Unicode, borne brute 256 unités UTF-16. La politique d’inscription n’est pas réappliquée aux comptes existants. |
| Confirmation | Comparaison exacte locale ; jamais envoyée à l’API. |

Les mots de passe ne sont ni tronqués par une transformation métier, ni trimés, ni normalisés. Ils restent temporairement dans la saisie et le corps de la requête, puis les champs mot de passe/confirmation sont vidés après la réponse, y compris en cas de refus. Aucun stockage persistant, journal, paramètre d’URL ou donnée analytique n’est ajouté. Les suggestions de saisie du gestionnaire de mots de passe du système restent disponibles.

## Écrans et erreurs

`AccountForm.tsx` partage la présentation et les protections de soumission entre les deux routes. `FormField.tsx` relie label et erreur par identifiants natifs, ajoute l’erreur au nom accessible et au hint, et rend les erreurs avec rôle alert. La couleur accompagne le texte ; elle n’est pas le seul indicateur.

Courriel avec clavier adapté et capitalisation désactivée ; nom public avec capitalisation par mots ; champs de mot de passe masqués, correction désactivée et suggestions current-password/new-password. Les touches Suivant déplacent le focus ; la dernière touche soumet. Le contenu défile, les taps restent utilisables avec le clavier et un KeyboardAvoidingView ajuste le contenu sur iOS. Les boutons gardent une hauteur minimale de 48 points.

La validation est commune aux services et aux formulaires. Les erreurs locales restent près des champs et le premier champ invalide reçoit le focus. Les détails serveur ne sont associés qu’aux champs autorisés ; leurs messages et valeurs bruts ne sont pas affichés. Le refus `INVALID_CREDENTIALS` donne un message générique sans distinguer compte absent, désactivé ou mauvais mot de passe. Les conflits d’inscription, erreurs réseau, stockage, timeout et réponses invalides n’entraînent aucun faux succès.

Une référence synchrone bloque les soumissions répétées, y compris au clavier avant le rendu du bouton désactivé. Pendant l’attente, les champs et le bouton sont bloqués. Aucun POST n’est réémis automatiquement. Une inscription quittée annule son attente et ignore sa réponse tardive ; cette annulation ne prouve pas l’annulation de la transaction serveur.

Sur 429 ou une autre erreur avec `retryAt` valide, le formulaire affiche le temps restant et interdit toute nouvelle soumission avant l’échéance. Modifier les champs ne contourne pas ce blocage. À l’échéance, le bouton redevient disponible, sans envoi automatique. Sans Retry-After valide, aucun délai arbitraire n’est inventé : le serveur reste responsable du quota.

## Navigation et adaptation du transport

- Inscription : `auth.register`, succès 201 validé, puis remplacement de la route par `/login`. Aucun login automatique ni session créée côté mobile ; aucun secret ni courriel dans l’URL.
- Connexion : action du fournisseur de session, puis `/profile` seulement après validation et écriture du refresh réussies. Une erreur garde la route publique.
- Une session déjà ouverte redirige les deux écrans vers le profil.

Les services auth consomment maintenant les DTO réellement renvoyés : login `{accessToken, expiresIn, refreshToken, user}`, refresh `{accessToken, expiresIn, refreshToken}`. `CurrentUser` conserve uniquement id, email et displayName ; les champs supplémentaires role/createdAt sont retirés du résultat destiné à l’interface.

`sessionTransport.ts` adapte ces réponses à la représentation interne du contrôleur existant, sans persister le jeton d’accès. Le renouvellement obtient l’identité via `GET /users/me` avec le nouveau Bearer sur un transport sans renouvellement récursif. Le contrôleur conserve ses protections de génération et vérifie l’identité d’une rotation. L’expiration d’accès est estimée depuis la réception et expiresIn ; la borne familiale active reste inchangée au renouvellement.

Limite du contrat serveur : il ne retourne pas l’expiration absolue de la famille. Après une restauration, la borne locale de sept jours est seulement une limite supérieure, et le serveur peut refuser plus tôt. Aucune validité distante n’est déduite du stockage local. Un 409 de refresh ferme prudemment la session et demande une reconnexion, sans rejouer la preuve ; la reprise avec une preuve distincte écrite par un autre processus reste à convenir avec l’équipe. Les appels concurrents du runtime unique sont regroupés.

## Simulation et vérifications

Le mode mock conserve sa mention visible et son compte de démonstration exclusivement fictif. Pour le parcours reproductible, utiliser `Mock-passphrase-2026!` et des adresses `example.invalid` ; le mock accepte seulement ce mot de passe fixe et ne conserve aucun mot de passe fourni. Cette convention de fixture ne modifie pas la validation des formulaires en mode réel. Le mock retourne les nouvelles formes de réponses et simule le conflit immédiat de renouvellement ; il ne prouve pas la rotation, la révocation ni les quotas du serveur réel.

Commandes exécutées depuis `mobile/` :

| Contrôle | Résultat |
|---|---|
| `npm run typecheck` | Réussi. |
| `npm test` | 127 tests réussis, 12 suites. |
| `npm run export:web -- --max-workers 2` avec EXPO_OFFLINE=1 | Réussi, 981 modules ; sortie dist ignorée par Git. |

Les tests d’interaction couvrent erreurs de saisie, confirmation différente, masquage, règle de connexion distincte, refus, soumissions répétées, quota avec et sans délai, association des erreurs serveur, timeout/panne, succès, navigation sans session après inscription et réponse tardive après sortie. Les tests de contrat exercent les DTO backend via un adaptateur Axios simulé et des identités fictives.

Les parcours sont validés uniquement en simulation. Aucune API d’authentification réelle n’a été appelée et aucun appareil ou émulateur n’a été testé. VoiceOver/TalkBack, clavier natif, autofill, grandes polices et SecureStore restent à vérifier sur appareil. Le navigateur ne dispose pas de SecureStore : l’export contrôle la compilation, pas une authentification Web.

Références d’interface : [TextInput](https://reactnative.dev/docs/textinput) et [accessibilité React Native](https://reactnative.dev/docs/accessibility), consultées pour les options de saisie et l’association des labels/erreurs.
