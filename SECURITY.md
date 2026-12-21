# Politique de sécurité

## Signaler une vulnérabilité

Ne créez **jamais** de ticket (issue), de discussion ou de pull request publique pour une vulnérabilité.

Utilisez le signalement privé de GitHub : onglet **Security** du dépôt, puis **Report a vulnerability** (Private Vulnerability Reporting). Si cette option n'est pas disponible, contactez directement un mainteneur du dépôt par message privé.

Merci d'inclure :
- le composant concerné (backend, web, mobile, infrastructure, pipeline) et la version ou le commit ;
- les étapes de reproduction et l'impact estimé ;
- une preuve de concept minimale, sans données personnelles réelles.

Ne joignez ni secret, ni jeton, ni identifiant de compte cloud réel.

## Versions prises en charge

| Branche | Prise en charge |
|---|---|
| `develop` (dernière révision) | Correctifs de sécurité |
| `staging` / `production` (dernière révision déployée) | Correctifs de sécurité |
| Autres branches et anciens commits | Aucune |

Le projet est un projet académique sans version publiée : seule la dernière révision est corrigée.

## Périmètre

Dans le périmètre : API backend (`backend/`), application web (`web/`), application mobile (`mobile/`), infrastructure Terraform (`infra/`), workflows GitHub Actions (`.github/`) et assistant IA.

Hors périmètre : déni de service volumétrique, ingénierie sociale, tests physiques, services tiers (GitHub, AWS, Google, SonarCloud) et tests sur des comptes ou des données qui ne vous appartiennent pas. Les tests sur l'environnement de staging exigent une autorisation préalable de l'équipe.

## Délais de réponse (objectifs)

| Étape | Objectif |
|---|---|
| Accusé de réception | 3 jours ouvrés |
| Première évaluation (gravité, périmètre) | 7 jours |
| Correctif ou contournement pour une gravité haute ou critique | 30 jours |
| Divulgation coordonnée | Après correction, d'un commun accord |

Ces délais sont des objectifs de bonne foi pour une équipe étudiante, pas un engagement contractuel.

## Divulgation responsable

Les signalements de bonne foi respectant cette politique ne feront l'objet d'aucune action. Les dépendances sont suivies par Dependabot et les secrets par Gitleaks. Voir `docs/devsecops/` pour les pratiques de sécurité en place.
