# STRIDE du client Web

Nouveau document du 21 décembre 2026. Analyse du code de base `5121a7a` et des corrections du serveur statique sur cette branche. Cette analyse intervient après la première implémentation.

## Actifs et frontières de confiance

- Le navigateur reçoit la SPA et sa politique CSP du serveur statique. Un utilisateur peut modifier le client, les identifiants d’objet et les entrées de formulaire. Les messages, annonces et réponses de l’assistant restent des données non fiables.
- La SPA communique avec l’API via HTTPS et la messagerie via WSS hors développement local. Le navigateur joint les cookies selon leurs attributs. L’API décide de l’identité, des droits et de la validité des mutations.
- Pour une image, l’API réserve un emplacement. Le navigateur transmet le fichier directement à S3 par POST présigné. L’API contrôle ensuite l’objet et réencode l’image avant publication.
- Les dépendances npm et la configuration de compilation traversent la frontière entre la CI et les scripts exécutés dans le navigateur. Un script autorisé peut agir au nom de l’utilisateur.

## Menaces et décisions

La probabilité estime la facilité d’exploitation avant contrôle et l’impact correspond au dommage plausible. Le risque résiduel suppose que les contrôles du code sont déployés. Les chemins abrégés partent de `web/`, sauf ceux commençant par `backend/`.

| Scénario | STRIDE | Probabilité | Impact | Mesure vérifiable | Contrôle restant à vérifier ou à ajouter | Risque résiduel |
|---|---|---|---|---|---|---|
| Injection HTML dans une réponse de l’assistant ou une annonce | T, E | Moyenne | Fort | Rendu texte React, tests dans `src/app/App.test.tsx` et `e2e/group-4-security.spec.ts`, scripts limités à la même origine | Tester chaque nouvelle surface de texte riche en navigateur | Modéré si un futur composant interprète du HTML |
| Une origine de configuration élargit les destinations de la CSP | I, T | Faible | Fort | `server.mjs` refuse les jokers et séparateurs après décodage. `server.test.mjs` vérifie API et stockage | Comparer la CSP reçue via CloudFront aux origines approuvées | Faible, une origine concrète mal choisie reste possible |
| Un site tiers provoque une rotation ou déconnexion | T, S | Moyenne | Fort | En-tête CSRF obligatoire côté client dans `src/services/api.ts`, contrôle serveur dans `backend/src/modules/auth/csrf.ts`, cookies Strict dans `cookies.ts` du même module | Vérifier le refus intersite sur la chaîne HTTPS réelle | Faible hors compromission du même site |
| Un script vole la session et usurpe l’utilisateur | S, I | Moyenne | Fort | Jeton d’accès en mémoire testé par `src/services/api.test.ts`, rafraîchissement par cookie Secure et HttpOnly dans `backend/src/modules/auth/cookies.ts` | Vérifier les attributs à la sortie du proxy, sans conserver les valeurs | Modéré, un script actif peut encore émettre des requêtes |
| Une réponse tardive restaure la session précédente | S, I | Moyenne | Fort | Renouvellement mutualisé et compteur de session dans `src/services/api.ts`, test de déconnexion concurrente dans `src/services/api.test.ts` | Vérifier la révocation entre onglets et la fermeture des sockets | Modéré tant que les clients restent désynchronisés |
| Un utilisateur substitue l’identifiant d’une annonce ou conversation | E, I | Élevée | Fort | Contrôles objet côté API couverts par `backend/tests/security/products-bola.test.ts` et `conversations-bola.test.ts` | Rejouer les parcours Web avec deux comptes isolés après évolution du contrat | Modéré pour les nouvelles routes |
| Un vendeur téléverse un fichier déguisé ou surdimensionné | T, D | Moyenne | Fort | POST sans cookies dans `src/services/api.ts`, confirmation dans `backend/src/modules/media/media.service.ts`, limites de pixels et réencodage Sharp dans `media.pipeline.ts`, tests `backend/tests/integration/product-images.test.ts` | Contrôler sur S3 l’expiration du formulaire et l’inaccessibilité du fichier brut | Modéré, coût du traitement et dépendance au décodeur |
| Une erreur ou un cache partagé divulgue des données privées | I | Moyenne | Fort | Erreurs HTML masquées dans `src/app/App.test.tsx`, type texte et nosniff des erreurs statiques dans `server.test.mjs` | Vérifier séparément no-store et la politique de cache des réponses API privées | Modéré au niveau du proxy |
| Interception des échanges API ou saturation par répétition | I, D | Moyenne | Fort | Origines HTTPS hors boucle locale dans `vite.config.ts` et `server.mjs`, délais d’attente et absence de rejeu automatique de l’assistant dans `src/services/api.ts` | Contrôler HSTS et les limites côté API via l’environnement autorisé | Modéré, les délais client ne bornent pas le travail serveur |
| Un expéditeur conteste un envoi ou un rejeu crée un doublon | R, T | Moyenne | Moyen | `sendMessage` transmet un `clientMessageId` stable lors du renouvellement dans `src/services/api.ts` | Corréler l’identifiant avec la persistance serveur et vérifier le rejeu concurrent sans journaliser le corps | Modéré, cet identifiant ne prouve pas l’auteur |
| Une dépendance compromise exécute du code dans la SPA | T, E | Moyenne | Fort | Versions verrouillées dans `package-lock.json`, audit via `npm run security:audit` | Examiner les changements transitifs de chaque PR et rejouer l’audit après publication d’un avis | Modéré pour les paquets sans avis publié |

## Vérification locale du 21 décembre 2026

Depuis `web/`, lancer `npm test -- server.test.mjs`. Avec les nouvelles assertions sur le serveur initial, 4 tests ont échoué et 5 ont réussi. Après correction, 9 sur 9 ont réussi. Les tests couvrent notamment le joker encodé dans le nom d’hôte API, les séparateurs CSP et le type `text/plain; charset=utf-8` des corps 400 et 404. La mauvaise configuration exige un accès aux paramètres de déploiement. Ces résultats locaux ne permettent pas d’attribuer une alerte ZAP à ce serveur.

Les points d’intégration prolongent le [registre Web](../../web/docs/WEB_REMAINING_RISKS.md). Pour la prochaine revue, Hanane et Mohamed confrontent chaque évolution de contrat à ces scénarios avant développement et joignent les résultats aux PR concernées.
