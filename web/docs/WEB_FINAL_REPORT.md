# Rapport final — responsabilité Web

Date des contrôles de cette phase : 20 décembre 2026. Périmètre : `web/` du worktree `feature/hanane-web-phase1`.

## Architecture auditée

Application React 19, TypeScript, Vite, React Router, Zod, Vitest/Testing Library et Playwright configuré avec Microsoft Edge. `src/services/api.ts` centralise les appels HTTP; `src/services/realtime.ts` adapte Socket.IO; `src/domain.ts` définit les schémas runtime Zod. `server.mjs` sert les fichiers de production et les en-têtes propres à ce serveur. Le navigateur n’est jamais une frontière d’autorisation.

## Résumé des groupes 1 à 5

- **Groupe 1 — fondations :** thème et adaptations responsives réalisés antérieurement. Les tests précédemment consignés sont décrits dans `WEB_TESTS.md`; aucune nouvelle assertion ne vaut validation des écrans authentifiés.
- **Groupe 2 — interface :** navbar, accueil, catalogue et écrans publics améliorés. Des E2E antérieurs ont couvert 360, 390, 768 et 1280 px. Profil, annonces personnelles et messagerie réelles restent bloqués sans session de test autorisée. Les DTO actuels ne fournissent pas d’image produit exploitable.
- **Groupe 3 — fonctionnalités :** pages publiques branchées en lecture sur l’API disponible, erreurs/loading/retry, formulaires et erreurs profil, historique/conversation côté UI, assistants en mode démo ou API clairement séparés. Aucun message, annonce, compte ou appel IA réel n’a été créé durant cette phase.
- **Groupe 4 — sécurité :** revue ciblée de code, tests négatifs CSRF, validation auth, redirects, sortie HTML et en-têtes du serveur statique. Résultats et limites dans `WEB_SECURITY_AUDIT.md`.
- **Groupe 5 — clôture :** cette documentation, la matrice de preuves et les commandes reproductibles sont ajoutées. Il reste une revue d’intégration par l’équipe et des validations dépendantes du Backend.

## Résultats mesurés

- Vitest : 57 tests réussis sur 6 fichiers après ajout des tests de sécurité.
- Playwright avec Edge : 2 tests du fichier `e2e/group-4-security.spec.ts` réussis (XSS multi-contextes rendu inerte, redirection protégée sans session, validation email/mot de passe sans requête d’écriture).
- TypeScript + Vite build de production : réussis.
- `npm audit --audit-level=moderate` : 0 vulnérabilité connue au moment de l’exécution.
- `npm ls --depth=0` : dépendances directes installées et résolues.
- `git diff --check` : réussi avant les derniers ajouts de documentation; à relancer après finalisation.

## Limites ouvertes

1. Les flags et la durée de vie réels des cookies (`HttpOnly`, `Secure`, `SameSite`), CORS, CSRF serveur, autorisations et révocation des sessions ne peuvent pas être prouvés depuis le seul Web.
2. Aucun test authentifié avec un compte de test autorisé n’a été fait.
3. L’intégration réelle messages temps réel et assistant n’a pas été appelée dans cette phase; le test d’intégration existant sous `integration/` effectue des écritures/messages et n’a donc pas été lancé.
4. La CSP et les en-têtes vérifiés sont émis par `web/server.mjs`, pas garantis sur reverse proxy/CDN/hébergement de production.
5. Le navigateur n’applique pas l’autorisation; le Backend doit contrôler chaque objet et chaque action.
6. Le mode démo persiste des annonces fictives dans `sessionStorage`; ces données ne représentent pas des données réelles.

## Préparation à l’intégration

Le code Web est compilable et ses tests automatisés sont verts. La préparation est **conditionnelle**, pas une homologation : obtenir la validation de Mohamed sur les contrats et contrôles serveur, un compte de test sans données sensibles, puis faire valider par Anas et Abdelilah les intégrations messagerie/IA. Voir `WEB_INTEGRATION.md` et `WEB_REMAINING_RISKS.md`.

Les résultats ne certifient ni l’application complète, ni son déploiement.
