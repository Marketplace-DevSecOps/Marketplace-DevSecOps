# Mesures de sécurité côté Web

## Mesures présentes et testées

- React rend les contenus comme texte; aucune API d’insertion HTML brute (dangerouslySetInnerHTML, innerHTML, outerHTML, document.write) ni exécution dynamique (`eval`, `Function`) repérée dans les sources ciblées.
- Les schémas Zod valident entrées et DTO, bornent plusieurs longueurs, prix, pagination, formes UUID et séquences de messages. À répéter côté serveur.
- Le client contraint l’origine API, exige HTTPS hors boucle locale, interdit une base API avec credentials/query/hash ou chemin inattendu et encode les paramètres.
- Access token en mémoire; cookie refresh géré côté serveur. En-tête CSRF ajouté aux appels refresh/logout; échec fermé si jeton manquant/mal formé. Ne pas journaliser les valeurs.
- Erreurs HTTP réduites à des messages connus; timeout/annulation; aucune reprise générique de mutations. `sendMessage` possède une exception explicite avec clé client et dépend de l’idempotence backend.
- Destination post-auth limitée au même origin et aux routes internes.
- `server.mjs` émet CSP, nosniff, X-Frame-Options, Referrer-Policy, COOP et Permissions-Policy, couverts par `server.test.mjs`.
- Mode démo annoncé et séparé; données fictives de démo éventuellement en `sessionStorage`, jamais présenté comme API réelle.

## Consignes de développement

1. Ne pas injecter du HTML API/IA. Si une fonction rich text est requise, adopter un format et un sanitizer maintenu avec politique restrictive et tests dédiés avant usage.
2. Ne mettre aucun secret, token, URL privée ou clé API dans les variables `VITE_*` : ces valeurs deviennent publiques dans le bundle.
3. Ne stocker aucun token d’accès/refresh dans Web Storage. Les cookies de session doivent être définis côté serveur avec flags adaptés au contexte HTTPS.
4. Toute autorisation doit être appliquée sur chaque endpoint Backend et par propriétaire/rôle; masquer une action n’est qu’un choix d’UX.
5. Les erreurs frontend peuvent afficher un identifiant de support borné, jamais stack, SQL, prompt interne, token ou corps brut d’erreur.
6. Ne pas autoriser les hôtes image arbitraires. Valider URL/protocole/origin et type de contenu côté serveur; fournir alt et dimensions dans un contrat approuvé.
7. Vérifier la CSP finale avec les scripts/assets réellement servis. Aucun `unsafe-inline`/`unsafe-eval` sans analyse de risque explicite.
8. Relancer npm audit, tests et build au moment de l’intégration; ne pas mettre à jour massivement sans revue.

## À configurer hors frontend

- HTTPS/TLS et HSTS au reverse proxy/plateforme.
- Cookies refresh `HttpOnly`, `Secure`, `SameSite` adapté, expiration/rotation/révocation.
- CORS par origine exacte; CSRF double-submit vérifié serveur; validation Content-Type et taille des corps.
- Cache privé `no-store` pour endpoints qui renvoient profil/conversations; rate limits et logs expurgés.
- CSP et autres headers de production identiques ou plus stricts que ceux testés sur le serveur statique local.

Ces mesures ne constituent pas une garantie que le Backend ou le déploiement est configuré ainsi.
