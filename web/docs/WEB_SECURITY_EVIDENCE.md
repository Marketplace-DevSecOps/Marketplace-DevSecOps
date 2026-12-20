# Matrice des preuves de sécurité Web

Date de vérification : 20 décembre 2026. Périmètre : frontend sous `web/`. Les états PASS décrivent uniquement le contrôle Web explicitement testé, jamais l’autorisation ou la sécurité du Backend. Les captures SEC_001 à SEC_005 sont des rendus Edge Playwright en démonstration locale ou avec fixture locale, sans compte réel.

| ID | OWASP / contrôle | Risque visé | Code concerné | Test correspondant | Capture / preuve | Résultat réel |
|---|---|---|---|---|---|---|
| SEC-01 | OWASP Top 10 A05 Injection; ASVS validation/sortie; WSTG client XSS | Texte utilisateur ou paramètre URL interprété comme HTML/JavaScript | `src/app/App.tsx` (Assistant/Catalog), React rendu texte | `e2e/group-4-security.spec.ts` (payload Assistant); `e2e/group-4-additional-evidence.spec.ts` (paramètre `q`) | `captures/security/SEC_001_assistant-texte-inerte-1280x800.png`; `SEC_004_catalogue-parametre-inerte-1280x800.png` | **PASS** — aucun élément actif ni effet JavaScript; aucune écriture |
| SEC-02 | A01 Broken Access Control UX; A07 session | Route privée révélée avant session | `src/app/App.tsx` routes `/profil` | `e2e/group-4-security.spec.ts` | `captures/security/SEC_002_profil-redirige-sans-session-1280x800.png` | **PASS** — redirection invitée observée; ce n’est pas une preuve d’autorisation serveur |
| SEC-03 | A07 Authentication Failures; validation auth | Soumission d’un e-mail invalide ou exposition visuelle du mot de passe | Auth dans `src/app/App.tsx` | `e2e/group-4-security.spec.ts`, test auth invalide; `App.test.tsx` | `captures/security/SEC_003_auth-validation-invalide.png` | **PASS** — alerte visible, champ masqué, aucune requête mutative |
| SEC-04 | A07; gestion de session/token | Vol de jeton via stockage persistant ou réponse refresh obsolète | `src/services/api.ts` | `src/services/api.test.ts`: jeton mémoire, refresh coalescé, session ancienne rejetée | Tests Vitest; pas de capture UI pertinente | **PASS** — simulation unitaire; cookie/rotation serveur réel non vérifiés |
| SEC-05 | A07; WSTG CSRF | Refresh/logout transmis sans jeton CSRF exploitable | `src/services/api.ts` | `src/services/api.test.ts`: cookie absent et encodage invalide, `fetch` non appelé | Test automatisé; pas de capture UI pertinente | **PASS** — garde côté client; validation CSRF serveur non testée |
| SEC-06 | A01; redirection interne sûre | Open redirect vers une origine externe ou chemin ambigu | `src/app/App.tsx` `safeInternalDestination` | `src/app/App.test.tsx`: destinations locales, `//host`, URL externe, antislash | Tests Vitest; état dépendant d’une navigation auth, capture non requise | **PASS** — destinations invalides remplacées par `/catalogue` |
| SEC-07 | A10; erreurs sûres | Stack, secret ou détails internes affichés dans l’interface | `src/services/api.ts`, catalogue/assistant dans `src/app/App.tsx` | `App.test.tsx`; `e2e/group-4-api-error-evidence.spec.ts` avec fixture 500 | `captures/security/SEC_005_catalogue-erreur-api-neutre-1280x800.png` | **PASS** — message UI neutre face à fixture locale; production réelle non testée |
| SEC-08 | A02; en-têtes de sécurité | Clickjacking, MIME sniffing ou politique navigateur faible | `server.mjs`, `server.test.mjs` | Tests isolés de headers CSP, nosniff, frame, referrer, COOP, Permissions-Policy | Sortie de tests serveur isolés; aucune capture navigateur de déploiement | **PASS** — uniquement serveur Node testé; hébergement et HSTS non testés |
| SEC-09 | A03 Supply Chain | Dépendance directe/transitive avec advisory connue | `package.json`, `package-lock.json` | `npm run security:audit`; `npm ls --depth=0` (résultats antérieurs consignés) | Sortie CLI consignée dans `WEB_TESTS.md`; pas de capture écran | **PASS** — audit précédent 0 vulnérabilité connue à sa date; à rejouer à l’intégration |
| SEC-10 | A08; API10; intégrité des données | DTO ou ACK inattendu accepté comme fiable | `src/domain.ts`, `src/services/api.ts`, `src/services/realtime.ts` | `domain.test.ts`, `api.test.ts`, `realtime.test.ts` | Tests Vitest; pas de capture UI pertinente | **PASS** — validation runtime testée; intégrité/autorisation serveur hors portée |
| SEC-11 | A04; transport et secrets frontend | API distante en HTTP ou secret codé en dur | `src/services/api.ts`, `.env.example` | `api.test.ts` HTTP distant rejeté; inspection ciblée des sources | Test API + inspection documentée; aucune capture pertinente | **PASS** pour garde HTTPS/config frontend; TLS réel et secrets de déploiement **NON TESTABLES** ici |
| SEC-12 | A01; API1/API5 | Accès ou mutation d’une ressource appartenant à autrui | UI `App.tsx`; autorisation effective en Backend | Route privée invitée testée; aucune requête authentifiée/écriture | SEC_002 prouve seulement la redirection UX; test d’autorisation Backend requis | **NON TESTABLE** sans environnement/compte sandbox et validation Mohamed |
| SEC-13 | API3/API8; A02 | CORS incorrect, cookie refresh sans flags ou CSP de production faible | Backend/proxy; hors code Web | Aucune vérification sur hôte HTTPS de staging | Pas de capture valide disponible | **NON TESTABLE** sans configuration/déploiement; coordination Mohamed et Abdelilah |
| SEC-14 | API4/API6; quotas et abus | Contournement de quota ou abus d’assistant/messagerie | Backend, service IA, Socket.IO | Aucun appel assistant réel, envoi de message ou scénario de quota | Tests locaux uniquement; aucune capture d’appel API | **NON TESTABLE** sans sandbox et quota autorisés; coordination Mohamed, Anas, Abdelilah |
| SEC-15 | A09; journalisation sans secrets | Jeton ou donnée sensible consignée côté client/serveur | `src/services/api.ts`, `src/app/App.tsx`; logs serveur non inclus | Inspection ciblée de source; tests API contrôlent les références bornées | Rapport d’inspection; aucune capture UI utile | **PASS** pour le comportement client inspecté; journaux de production **NON TESTABLES** |

## Captures réellement produites

- SEC_001 : Assistant en mode démo, charge utile contenant `img/onerror`, SVG `onload` et lien `javascript:` rendue comme texte inerte.
- SEC_002 : `/profil` redirigé vers `/connexion` sans session.
- SEC_003 : formulaire de connexion avec e-mail fictif invalide; le mot de passe n’est pas affiché en clair.
- SEC_004 : paramètre `q` malveillant affiché dans le champ de recherche comme texte, sans nœud actif.
- SEC_005 : UI catalogue après une réponse 500 injectée localement par Playwright; le message neutre est visible, les détails de fixture sont absents. Ce n’est pas une réponse du Backend.

Toutes sont 1280 × 800 pixels CSS, vérifiées après génération. Les noms de fichiers sont uniques et aucune capture antérieure n’a été écrasée.

## Contrôles sans capture UI

CSRF, stockage/rotation de jeton, redirections calculées, schémas DTO, en-têtes, HTTPS et audit npm sont prouvés par tests ou sorties de commande. Une capture UI ne démontrerait pas fidèlement ces contrôles. Les contrôles Backend, staging, identité réelle, CORS, cookies, quotas, journaux production et autorisations objet restent hors validation Web.
## Bilan chiffré de cette matrice

- Contrôles/exigences suivis : **15** (SEC-01 à SEC-15).
- Scénarios Playwright de sécurité documentés : **4**; 2 cas historiques SEC_001–003 sont repris du rapport antérieur et 2 cas additionnels ont été exécutés dans cette passe.
- Captures PNG réellement présentes et inspectées : **5**, toutes 1280 × 800.
- Lignes dont le contrôle principal est **NON TESTABLE** : **3** (SEC-12 à SEC-14). Des limites secondaires de déploiement/session sont aussi indiquées dans SEC-04, SEC-08, SEC-11 et SEC-15.
- Suite unitaire Web exécutée dans cette passe : **57/57**; build TypeScript/Vite réussi.
