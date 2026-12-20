# Points d’intégration et décisions d’équipe

## Mohamed — Backend/API

1. Confirmer les contrats de `auth/register`, `auth/login`, `auth/refresh`, `auth/logout`, `users/me`, produits et annonces personnelles; fournir compte de test autorisé et procédure d’expiration/révocation sans mot de passe dans un ticket ou rapport.
2. Documenter cookie refresh : nom, flags HttpOnly/Secure/SameSite/domain/path/max-age; mécanisme CSRF exact (cookie lisible, header, origine, erreurs token absent/invalide) et CORS avec credentials pour le domaine Web.
3. Confirmer que chaque route de lecture/mutation vérifie owner/role côté serveur et renvoie `401/403` approprié. Confirmer l’idempotence de `clientMessageId` avant tout retry du message.
4. Fournir le contrat image produit validé : propriété (nom), cardinalité, schéma objet (URL, alt, ordre, dimensions/type), politique d’URL/origin, stockage, taille/formats autorisés et fallback. Aucun champ DTO n’est inventé par le Web.
5. Confirmer cache HTTP des profils/conversations, rate limits, CORS, CSP/HSTS au serveur réel et politique d’erreurs/correlation IDs.

## Anas — Mobile / temps réel

- Confirmer ACK et events Socket.IO partagés, règles join/leave, token transport, révocation de session et politique de reconnexion/backoff; définir comment éviter les doublons sur envoi et reprise d’historique.
- L’intégration partagée existante envoie effectivement des messages; elle ne sera exécutée qu’avec accord explicite pour un environnement/compte dédié.

## Abdelilah — IA / DevSecOps

- Confirmer le contrat `assistant/chat`, quota, limites entrée/historique, modération, erreurs, mode provider/mock et politique de données personnelles. Le endpoint IA n’a pas été appelé ici.
- Dans CI, prévoir tests unitaires/build, audit de lockfile/SCA et vérifications d’artefacts/SAST selon propriétaire pipeline. Aucune workflow partagé n’a été modifié.
- Confirmer headers de production (CSP, HSTS, nosniff, referrer, permissions, frame) et TLS sur l’hôte réel.

## Dépendances et fichiers Web touchés après décision

Contrat image : `src/domain.ts`, `src/services/api.ts` mapper et composants `ProductArtwork`/`Detail`/`ProductGrid`, tests associés. Session/cookies/erreurs : `src/services/api.ts`, `src/services/api.test.ts`, `src/app/App.tsx`/tests, seulement après contrat confirmé. Temps réel : `src/services/realtime.ts`, `src/services/messageHistory.ts`, composants LiveMessages et tests, sans changer le contrat unilatéralement. Assistant : composant Assistant, schéma `domain.ts` et tests, après spécification et quota de test.
