# Correction de la couverture Sonar - CI #262

Le contr�le Sonar du commit `6cde7a1cce1b49be4aa127dadc6f18385931bd1b` �choue sur un seul crit�re : 27,55 % de couverture du nouveau code, pour un seuil requis de 80 %. Les avertissements Node.js 20 sont distincts de cet �chec.

Le d�tail Sonar montre 177 lignes nouvelles non couvertes : 106 dans `infra/scripts/teardown.ps1`, 34 dans `.github/zap/check-alerts.py`, 25 dans `.github/scripts/wait-for-ci.mjs` et 12 dans les configurations Web. Les tests CI et ZAP existaient, mais leurs mesures n'�taient pas import�es. Le scan signalait aussi 18 chemins LCOV non r�solus.

La CI collecte maintenant les rapports Node LCOV, Python Cobertura et PowerShell au format g�n�rique Sonar. Le script de normalisation rattache chaque chemin LCOV � son application, v�rifie son existence et retire les enregistrements de fichiers de tests et du client Prisma g�n�r� d�j� exclu de Sonar. Les d�clarations TypeScript sans code ex�cutable ne figurent pas dans le rapport V8 Web. Les tests v�rifient notamment les chemins Docker, Linux et Windows. Les seuils du Quality Gate et les exclusions applicatives sont inchang�s.

Les tests PowerShell remplacent les commandes AWS et Terraform par des doubles qui ne peuvent pas contacter le cloud. Ils v�rifient l'export, les modes de lecture seule, la confirmation, l'ordre main/bootstrap et l'arr�t sur erreur. Ils ont r�v�l� une collision insensible � la casse entre la fonction `Aws` et la commande `aws`, ainsi que l'absence de contr�le de certains codes de sortie Terraform. Ces d�fauts sont corrig�s.

Les actions checkout/artifact encore ex�cut�es avec Node.js 20 sont remplac�es par des versions officielles utilisant Node.js 24 et �pingl�es par SHA.

Validation locale : 84 tests Web, 9 tests PowerShell, 8 tests Python, 6 tests Node des contr�les CI ; build Web r�ussi. La couverture de lignes Web est de 84,92 %. La mesure PowerShell provient de l'ex�cution des tests et non d'une d�claration manuelle.

Validation GitHub du commit `0c8505d53bb3c0931e66e2f519712130d6bb6ab4` : les tests et l'int�gration commune r�ussissent. Sonar mesure **90,61 % de couverture du nouveau code**, contre 27,55 % avant correction. Son unique condition encore en �chec est une alerte sur l'installation pip : l'option `--only-binary=:all:` est maintenant impos�e. Le verdict final doit �tre v�rifi� sur le commit portant cette derni�re correction.
