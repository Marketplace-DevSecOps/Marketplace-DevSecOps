# Vérifications du 21 décembre 2026

Windows, Node 24.18.0, npm 11.16. Installation initiale par npm ci, puis ajout de deux dépendances compatibles avec Expo 58 au verrou mobile. Exécution depuis mobile sans ajout de paramètre mock aux exports.

| Commande | Sortie | Résultat |
|---|---:|---|
| `npm run typecheck` | 0 | TypeScript sans émission |
| `npm test` | 0 | 497 tests réussis dans 37 suites, aucun snapshot mis à jour |
| `npm run test:release` | 0 | 3 tests réussis |
| `npm run demo:policy:test` | 0 | 4 tests réussis |
| `npm run security:source` | 0 | 139 fichiers, 0 blocage, 17 candidats à examiner |
| `npm run export:web` | 0 | Export local dans dist |
| `npm run demo:bundle:android` | 0 | Bundle Hermes de 3,8 Mo dans .expo/demo-android |

Un passage ciblé avait dépassé le délai de 5 secondes d’un test de navigation. Les deux suites complètes suivantes ont réussi sans changer le délai. Après ajustement du pied de fiche, TypeScript et les 27 tests de product-detail et contact-seller ont également réussi.

Le [rapport de sécurité](security-source.json) conserve le statut manual_review_required. Deux candidats concernent la simulation et quinze les tests. Seul le chemin du rapport a changé pour rester dans mobile. Les règles et conditions de blocage restent actives.

## Plateformes

- **Expo Web** · Chromium sur Windows. 17 captures dont une avant, six tailles de catalogue, recherche et effacement, filtres, erreur de prix, fiche sans média, défilement, destination du contact invité, assistant, session indisponible, lien rejeté et préférence de mouvement réduit. Voir [les mesures](visual-results.json). Aucun compte réel. L’absence de SecureStore bloque la connexion et l’inscription. Le retour après connexion et les fonctions privées sont couverts dans Jest.
- **Android** · Bundle construit. Exécution native non effectuée. Aucun appareil dans adb devices et aucun émulateur configuré. TalkBack, clavier, rotation native et lancement non exécutés.
- **iOS** · Exécution native et VoiceOver non exécutés. Aucun appareil ni simulateur iOS disponible sous Windows.

Les tests vérifient le passage à une colonne à 200 %, les libellés accessibles et les limites Unicode. Le rendu natif agrandi reste à vérifier. Les rapports de contraste et les licences figurent dans [DESIGN.md](DESIGN.md). Dimensions des PNG du signe contrôlées en 24, 32 et 48 pixels. Aucun appel payant, déploiement, publication ou fusion.
