# Client Web Marketplace

Client React + TypeScript des parcours WEB-01 à WEB-10. Il est livré en mode de démonstration locale tant que les contrats métier du backend, Socket.IO et l'assistant ne sont pas disponibles.

## Démarrage

```powershell
cd web
npm.cmd ci
npm.cmd run dev
```

Pour les contrôles de livraison : `npm.cmd test`, `npm.cmd run build` et `npm.cmd run security:audit`. Les versions exactes et l'arbre reproductible sont fixés par `package.json` et `package-lock.json`.

## Parcours

- Accueil, catégories, catalogue, recherche temporisée dans l'URL, filtres, tri, détail et état annonce retirée.
- Inscription/connexion de démonstration, validation Zod, confirmation du mot de passe et destination interne contrôlée.
- Publication/édition d'annonce, prix décimal borné, profil et confirmation de suppression.
- Messagerie et assistant IA simulés, états vides, chargement, erreur, focus visible, lien d'évitement et responsive.

Le compte de démo est conservé uniquement en mémoire. Les annonces fictives peuvent être mémorisées dans `sessionStorage`; elles ne contiennent ni token ni donnée personnelle réelle. Les identifiants d'annonce ont un propriétaire distinct du nom public, afin d'éviter que deux personnes portant le même nom partagent l'édition dans la démo.

## Client HTTP et frontière de confiance

`src/services/http.ts` fournit un transport commun avec délai maximal de 10 s, annulation via `AbortSignal`, Bearer conservé en mémoire, cookies de session, erreur normalisée et validation de réponse Zod au point d'appel. Hors localhost, la base d'API doit utiliser HTTPS. Le chemin est limité à l'origine et à la base configurées. Le transport n'enregistre aucune requête ni donnée sensible et ne retente pas automatiquement les 401.

Le rafraîchissement de session, le jeton CSRF et la réauthentification Socket.IO restent à brancher après accord sur les contrats serveur. Le backend actuel expose seulement son endpoint de santé : les routes de compte, catalogue, profil, conversation, mutation et IA sont absentes. Les gardes React améliorent l'ergonomie ; le serveur doit vérifier identité, propriétaire et participant à chaque lecture et mutation.

Le rendu des annonces et sorties assistant est textuel. Aucun contenu reçu n'est injecté en HTML. Aucune valeur `VITE_*` ne doit contenir de secret.

## Limites restantes

- API réelle, cookies `HttpOnly/Secure/SameSite`, protection CSRF, révocation et autorisation inter-comptes à valider avec Mohamed.
- Pagination/cancellation réseau, messages REST/Socket.IO, accusés et reprise à valider avec Anas.
- Contrat assistant, quota, références autorisées et réponses malformées à valider avec Abdelilah.
- Parcours DAST contre API et preuves de sécurité serveur impossibles avant la disponibilité de ces services.
- La référence exacte des 11 pratiques Tier 1 n'est pas dans le dépôt et ne sera pas supposée.
