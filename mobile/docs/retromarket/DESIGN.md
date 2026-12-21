# RetroMarket · Le marché imprimé

## Repères pour l’équipe Web

La source des couleurs est [theme.ts](../../src/theme/theme.ts). Le papier couvre les écrans, la surface distingue les champs et les messages reçus. L’encre sert aux prix. Le vermillon signale le geste principal. Le pin identifie les messages envoyés et le focus.

| Rôle | Couleur |
|---|---|
| background | `#FAF6ED` |
| surface | `#FFFEFA` |
| text | `#231E1A` |
| muted | `#655D54` |
| primary | `#B93820` |
| pressed | `#912A18` |
| onPrimary | `#FFFFFF` |
| accent | `#145548` |
| accentSurface | `#E0EEE6` |
| saffron | `#F6CD62` |
| border | `#D9D0C2` |
| inputBorder | `#817568` |
| danger | `#A62235` |

Le voile des feuilles utilise `#231E1A66`. Les filets sont décoratifs. Les champs utilisent le contour plus sombre.

## Marque et fontes

- [Signe](../../assets/brand/mark-color.svg) et [version monochrome](../../assets/brand/mark-mono.svg). Sur 32 unités, le bord droit passe par (21,3), (30,12), (30,20), (21,29). La découpe circulaire est centrée en (24,16), rayon 2. Le R est dessiné en réserve crème.
- [Logotype vectorisé](../../assets/brand/logotype.svg) avec signe de 32, espacement de 8, Fraunces 800 à 26 et approche de −0,6. Un seul nom accessible. Le dossier [brand](../../assets/brand/) contient les sources adaptatives, le masque monochrome, le lancement et les exports PNG. Génération depuis mobile avec `node scripts/render-brand.cjs` et Playwright déjà installé.
- [Fraunces](https://github.com/google/fonts/tree/main/ofl/fraunces) 700 et 800, taille optique 24. [Licence OFL](../../assets/fonts/fraunces-OFL.txt).
- [DM Sans](https://github.com/google/fonts/tree/main/ofl/dmsans) 400, 500 et 700, taille optique 14. [Licence OFL](../../assets/fonts/dmsans-OFL.txt).
- Instances statiques locales produites via fontTools. Le repli initial utilise les familles système. Si le chargement échoue, une indication reste visible. Les dépendances ajoutées sont expo-font pour le chargement et react-native-svg pour les tracés.
- Titres 32/38 et 24/30. Prix de fiche 20/26, prix de carte 17/22, corps 16/24 et métadonnées 14/20. Marges de catalogue de 16 puis 24 dès 600. Une colonne sous 350 ou avec un facteur de texte ≥ 1,5, deux à partir de 350 et trois dès 700. Gouttière de 12, photo 4:5, fiche en image entière. Rayons de 8, 12 et 20. Boutons de 52 minimum, icônes dans une cible de 48.

## Contraste

Rapports calculés sur les couleurs opaques par luminance relative sRGB. Les états désactivés, le rendu des lecteurs d’écran et les photos ne sont pas évalués par ce calcul.

| Premier plan | Fond | Rapport | Seuil |
|---|---|---:|---:|
| text | background | 15.31 | 4.5 |
| muted | background | 6.00 | 4.5 |
| danger | background | 6.71 | 4.5 |
| primary | background | 5.34 | 4.5 |
| accent | background | 8.04 | 4.5 |
| inputBorder | background | 4.16 | 3 |
| text | surface | 16.36 | 4.5 |
| muted | surface | 6.41 | 4.5 |
| danger | surface | 7.17 | 4.5 |
| primary | surface | 5.70 | 4.5 |
| accent | surface | 8.59 | 4.5 |
| inputBorder | surface | 4.45 | 3 |
| onPrimary | primary | 5.75 | 4.5 |
| onPrimary | pressed | 8.24 | 4.5 |
| onPrimary | accent | 8.67 | 4.5 |
| text | saffron | 10.87 | 4.5 |
| accent | accentSurface | 7.24 | 4.5 |
