# Phase 2 — Corrections et retests

## Vulnérabilités frontend confirmées

Aucune vulnérabilité frontend exploitable nouvelle n'a été reproduite dans les parcours exécutés. Aucun correctif d'application n'a donc été apporté dans cette phase. Les protections existantes ont été testées ou inspectées avec le niveau de preuve indiqué dans le registre.

## Écart d'exécution à corriger avant le prochain audit

Le script `npm.cmd run lint` n'a pas pu démarrer : `eslint` n'est pas présent et `npm.cmd ls --depth=0` rapporte aussi absents `@eslint/js`, `globals` et `typescript-eslint`. `npm audit` s'est tout de même exécuté sur le lockfile et ne rapporte aucun advisory. Aucun paquet n'a été installé, aucune version ni lockfile n'a été modifié.

Action suivante : restaurer les dépendances Web depuis `web/package-lock.json` avec la procédure approuvée par l'équipe, puis relancer `npm.cmd run lint`. Cette action n'a pas été exécutée pendant Phase 2.

## Retests exécutés

| Cible | Commande / méthode | Résultat |
|---|---|---|
| Suite Web | `npm.cmd test -- --reporter=dot` puis `npm.cmd test -- --reporter=verbose` | 104/104, 10/10 fichiers |
| TypeScript + build | `npm.cmd run build` | `tsc -b` et Vite réussis |
| UI sécurité publique | Playwright Edge, serveur Vite temporaire 5191, `VITE_DEMO_MODE=true` | 3/3 : XSS assistant inerte (démo), route privée redirigée, email invalide rejeté sans POST |
| Erreur API UI | Playwright Edge, Vite temporaire, `VITE_DEMO_MODE=false`, route API interceptée par fixture 500 | 1/1; message neutre, marqueur interne absent; Backend non appelé |
| Dépendances | `npm.cmd audit --audit-level=moderate --json` | 0 advisory connue, instantané du registre |
| Lint | `npm.cmd run lint` | BLOQUÉ avant analyse : binaire et trois paquets ESLint absents |
| Fichiers source maps | Inspection de `web/dist` après build | 0 fichier `.map` local |

Le premier lancement du test d'erreur API s'est fait par erreur avec `VITE_DEMO_MODE=true`; ce test a échoué parce que l'application démo ne lance pas de requête API. Il a été relancé séparément avec `VITE_DEMO_MODE=false` et la fixture 500, puis a réussi 1/1. Le fichier généré `web/test-results/.last-run.json` conserve le statut de ce premier lancement échoué; il n'a pas été supprimé ni réécrit manuellement. Les résultats définitifs des relances sont dans `reports/playwright-mode-true.txt` et `reports/playwright-mode-false.txt`.

## Retests non exécutés

- Pas de seconde exécution API avec compte, refresh, écriture, upload ou messagerie : le serveur API actif pointe sur la base dev.
- Pas de probes SQL injection, BOLA/IDOR, mass assignment, RBAC ou upload contre `marketplace_dev`.
- Pas d'expiration réelle de session (TTL serveur trop long pour un test court; pas d'horloge de test configurée).
- Pas de test HTTPS/HSTS sur staging, de SAST, de scanner de secrets complet, de scan image Docker, ni de génération SBOM.
- Aucun screenshot Phase 2 : les quatre tests Playwright n'ont pas de nouvel état visuel qui ne dupliquerait pas les captures Phase 1; les sorties machine correspondantes sont dans `reports/`.
