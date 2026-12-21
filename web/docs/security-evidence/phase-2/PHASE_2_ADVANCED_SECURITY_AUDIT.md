# Phase 2 — Audit avancé de sécurité Web

Date d'exécution : 21 décembre 2026
Révision inspectée : `09376964f9c5b2e0fa14fba0ab9f0a3ad96bda8c`
Branche : `feature/hanane-web-phase1`

## Portée et méthode

Audit du client Web, de ses tests, de son build de production, des dépendances npm et du serveur statique Web. Le Backend et les workflows partagés ont été lus en diagnostic, sans modification. Aucun compte, annonce, message ou appel IA n'a été créé ou envoyé pendant cette phase.

L'API active sur `127.0.0.1:3000` est reliée à `db-dev/marketplace_dev`. Un conteneur distinct `marketplace-db-test-1` expose `marketplace_test` sur le réseau local et utilise un stockage temporaire. Aucun serveur Backend de test n'était lancé dessus et les dépendances Backend ne sont pas installées dans ce checkout. En conséquence, les probes qui écrivent ou testent des autorisations sur des enregistrements isolés n'ont pas été envoyées à l'API de développement.

## Résultats réellement obtenus

| Contrôle | Résultat observé | Portée |
|---|---|---|
| Vitest Web | 104/104, 10 fichiers, succès | Contrôles frontend et serveur statique local; les tests de services utilisent des transports simulés. |
| TypeScript et build | `npm.cmd run build` réussi (`tsc -b` puis Vite) | Build local Web. Aucun test Backend. |
| Playwright / Edge | 3/3 scénarios en mode démo, succès | XSS assistant rendu comme texte, redirection privée, validation email; pas une preuve API. |
| Playwright / Edge, mode API | 1/1 scénario, succès | Réponse HTTP 500 fournie par une fixture Playwright; aucun Backend appelé par ce scénario. |
| npm audit | 0 advisories connues dans l'instantané du registre | Contrôle à la date d'exécution; ne couvre pas le code. Les déclarations `dependencies` et `devDependencies` correspondent au lockfile; l'entrée verrouillée `ws` est `8.23.1`, conforme à `overrides.ws`. |
| ESLint | BLOQUÉ | Le script existe, mais `eslint`, `@eslint/js`, `globals` et `typescript-eslint` sont absents de `web/node_modules`; `npm ls --depth=0` confirme l'installation locale incomplète. Aucune installation effectuée. |
| SAST dédié | NON EXÉCUTÉ | `semgrep`, `trivy`, `gitleaks`, `osv-scanner` et `syft` ne sont pas disponibles localement. |
| Scan manuel de secrets | Aucun motif courant détecté dans le texte Web non-environnement analysé | Scan limité, pas équivalent à un scanner secrets complet; fichiers `.env*` exclus. |
| Cartes API publiques | GET health, catégories et produits : 200 | Lecture seule, résumé sans imprimer les données produits. |
| Source maps | 0 fichier `.map` dans le build Web local | Ne prouve pas la configuration de l'hébergement distant. |

Les journaux produits par cette exécution sont dans `reports/`. Les tests unitaires ne sont pas présentés comme preuve de protection côté serveur. Le rapport de Phase 1 reste la source pour les contrôles réellement exécutés alors; ses captures ne sont pas remplacées.

## Analyse du code Web

- Aucun `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML` ou `document.write` trouvé dans `web/src` et `web/server.mjs`. Le texte non fiable est rendu comme texte React; la démonstration Playwright de l'assistant est explicitement en mode démo.
- Les tokens d'accès sont conservés en mémoire par `src/services/api.ts`; le cookie de rafraîchissement reste géré par le serveur. Les tests client couvrent les courses de refresh et le garde CSRF côté client.
- `safeInternalDestination` refuse les destinations externes, les chemins `//` et les antislashs. Le test d'interface rejette une destination de retour externe.
- Les DTO utilisent Zod, généralement avec des objets stricts; les URLs média sont limitées à l'origine API et `/media/`.
- Les contrôles d'upload du navigateur vérifient MIME déclaré, taille et URL de dépôt HTTPS. Ils ne prouvent ni le contenu réel du fichier ni l'autorisation, le stockage ou l'accès côté serveur.
- Le serveur statique Web accepte GET/HEAD, valide les chemins et ajoute CSP, anti-frame, `nosniff`, COOP, Referrer-Policy et Permissions-Policy. Ces assertions sont exécutées par `server.test.mjs` dans la suite Vitest; le navigateur Vite de développement n'offre pas les mêmes headers.
- Aucun correctif d'application n'a été nécessaire : cette phase n'a pas reproduit de vulnérabilité frontend. Les limites et les tests négatifs bloqués sont inscrits dans le registre.

## DevSecOps et limites ouvertes

`npm audit` ne signale aucune vulnérabilité connue. La commande ESLint échoue avant l'analyse car les paquets de lint sont absents de l'installation locale; le lockfile n'a pas été changé et aucun paquet n'a été installé. Les scans SAST, secrets complets, conteneur et SBOM ne sont pas disponibles ici. Les workflows examinés déclarent `contents: read` au niveau global pour plusieurs jobs; certaines références d'actions sont par tag, et non par SHA. Cette observation concerne `.github/workflows/**` et est transmise au responsable CI/DevSecOps, sans modification.

Les tests BOLA/IDOR, RBAC, SQL injection, expiration réelle, XSS stocké/API, upload réel, WebSocket avec session et HTTPS/HSTS restent en attente d'un Backend de test vérifié et/ou d'un staging autorisé. La présence d'une base `marketplace_test` seule ne permet pas de compter ces scénarios comme exécutés.

## Conclusion

**État : validation Web partielle, intégration sécurité complète non validée.** Les tests client et build sont verts; les tests Backend à état, le lint et plusieurs contrôles d'infrastructure restent bloqués. Aucun commit, push, fetch, pull, merge, rebase, reset ou changement de branche n'a été effectué. Les trois stashes ont été conservés.
