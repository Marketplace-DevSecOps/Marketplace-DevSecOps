# Contrôle avant commit — nouveau, 21/12/2026

Pour Mohamed, Hanane, Anas et Abdelilah, installer Node 24, Git et Gitleaks 8, puis à la racine exécuter `npm ci --ignore-scripts --prefix backend`, `npm ci --ignore-scripts --prefix web` et `git config --local core.hooksPath .githooks`. Conserver la valeur précédente si un autre hook est installé. La restaurer ou utiliser `git config --local --unset core.hooksPath` pour désactiver. Aucun script d’installation ne l’impose.

Le hook vérifie le diff indexé avec .gitleaks.toml puis le contenu indexé JS/TS de backend et web, y compris en cas d’indexation partielle. Le job secret-scanning de ci.yml réexécute Gitleaks v8.30.1 indépendamment du poste.

Essai local dans un index temporaire issu de HEAD, fichier example-demo.txt avec marqueur EXAMPLE et jeton fictif aléatoire, sans commit. Sortie expurgée du hook :

    WRN leaks found: 1
    hook exit 1
    INF no leaks found
    clean exit 0

Au cadrage, rattacher chaque exigence de docs/responsibilities à une menace de [l’index](../../threat-models.md) et définir son test négatif avant de coder. Vérifier ensuite l’index puis les contrôles de PR. Cet ordre est la procédure proposée, sans présumer de la date de rédaction des anciens modèles.
