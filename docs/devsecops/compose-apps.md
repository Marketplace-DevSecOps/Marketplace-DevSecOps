# Applications Web et Mobile avec Docker Compose

À la racine du dépôt, copier `.env.example` vers `.env` pour l'interpolation PostgreSQL et préparer `backend/.env` à partir de son exemple. Ne pas committer ces fichiers. Les valeurs sensibles d'exemple doivent être remplacées localement. Sous Compose, `CORS_ORIGINS` provient du `.env` racine et contient par défaut les origines locales Web et Expo. Hors Compose, configurer cette variable dans `backend/.env`. Les entrées `environment` de Compose ont priorité sur `env_file`.

```sh
docker compose config --quiet
docker compose build backend web mobile
docker compose up -d --wait db-dev db-test
docker compose run --rm --no-deps backend npm run db:migrate:deploy
docker compose up -d backend web mobile
docker compose ps
curl -f http://localhost:3000/api/v1/health
curl -f http://localhost:5173/
curl -f http://localhost:8081/
```

Le service `web` compile Vite en mode réel (`VITE_DEMO_MODE=false`) et sert les fichiers sur le port local 5173. `WEB_API_BASE_URL` permet de définir l'URL publique de l'API au moment du build ; sa valeur locale par défaut est `http://localhost:3000/api/v1`. Toute modification de cette URL demande de reconstruire l'image. Ce Compose active explicitement `VITE_ALLOW_LOCAL_HTTP=true` pour le loopback local. L'image Web seule garde cette option désactivée par défaut : une livraison utilise HTTPS. Aucun domaine distant HTTP n'est accepté.

Le Compose remplace aussi `DATABASE_URL_MIGRATE` par l'adresse interne de `db-dev` pour la commande CLI ci-dessus. Le contrôle `/health` vérifie la vivacité, pas les migrations : ne pas omettre cette étape sur une base vide. Les identifiants propriétaires du Compose sont réservés à ce développement local. Pour une livraison, suivre `docs/backend/db-roles.md` et ne pas fournir le rôle de migration au processus API.

Le service `mobile` démarre le serveur de développement Expo pour l’aperçu Web et les builds de développement. Il écoute sur le port local 8081 et utilise `EXPO_PUBLIC_API_MODE=real`, `EXPO_PUBLIC_API_URL` et `EXPO_PUBLIC_ALLOW_LOCAL_HTTP=true`. `MOBILE_API_URL` définit l’URL publique de l’API, par défaut `http://localhost:3000/api/v1`. Sur un téléphone réel, `localhost` désigne le téléphone : fournir une URL HTTPS joignable depuis cet appareil et adapter les ports publiés ainsi que `CORS_ORIGINS` pour une origine Web distante. Un conteneur Docker ne produit pas un APK ou un IPA. Le serveur Expo n’est pas un déploiement de production.

Les noms `backend`, `db-dev` et `db-test` sont réservés à la communication interne Docker. Les clients Web s’exécutent dans le navigateur et doivent utiliser une URL accessible depuis ce navigateur, jamais `http://backend:3000`. Aucun mot de passe, jeton ou clé API ne doit être placé dans `VITE_*`, `EXPO_PUBLIC_*` ou les arguments de build : ces valeurs sont publiques dans les bundles.

Le backend conserve sa configuration Compose actuelle. Les nouvelles images excluent les fichiers `.env` et les dépendances locales du contexte Docker ; le Web s’exécute sous un utilisateur non privilégié et le service Expo est destiné au développement local. Les services `web` et `mobile` attendent le lancement du conteneur backend ; vérifier séparément sa santé et appliquer les migrations de base de données selon le guide backend avant de tester les parcours connectés.
