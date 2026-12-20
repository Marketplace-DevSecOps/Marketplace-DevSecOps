# Index des captures Web

## Groupe 2

Captures historiques accueil, catalogue, navigation, détail, authentification, redirections invité et états API : `../captures/group-2/`. Plusieurs exécutions sont conservées; lire le nom et le bandeau de mode avant d’interpréter les données.

## Groupe 3

Captures démo responsive (360 × 800, 390 × 844, 768 × 1024, 1280 × 800) et API publique : `../captures/group-3/`. Les fichiers `g3-live-api-*` montrent des réponses issues d’appels API, sans prouver qu’il s’agit de données de production.

## Groupe 4 — sécurité

Les preuves visuelles de sécurité sont indexées dans [`../captures/security/README.md`](../captures/security/README.md). Cinq fichiers SEC_001 à SEC_005 sont conservés et reliés à un scénario Playwright. Les captures 001–004 sont en démonstration locale; 005 utilise une fixture 500 interceptée, pas le Backend. Les contrôles invisibles (CSRF, jeton, headers, dépendances) sont reliés à des tests/sorties plutôt qu’à des images UI.

Les noms de capture sont uniques; les captures antérieures ne sont pas écrasées. Les anciennes captures navbar du Lot 1 ne sont pas présentes dans `web/captures` et ne sont pas inventées ici.
