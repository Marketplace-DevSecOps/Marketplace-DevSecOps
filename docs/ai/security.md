# Sécurité de l’assistant RetroMarket

## 1. Périmètre et hypothèses

Cette analyse porte sur l’assistant informatif et son intégration fonctionnelle actuelle. Le projet n’utilise pas de RAG, d’embeddings, de base vectorielle, de mémoire persistante d’assistant ni de fournisseur LLM distant opérationnel. Le contexte fourni au modèle doit donc rester un document statique contrôlé, sans secret ni donnée personnelle.

La référence de risque utilisée est l’[OWASP Top 10 for LLM Applications 2026](https://genai.owasp.org/top-10-for-llm-applications-2026/). Les contrôles ci-dessous sont des mesures applicables au produit, pas une certification de conformité.

## 2. Frontières de confiance

| Zone | Niveau de confiance | Règle |
|---|---|---|
| Instructions système et règles serveur | Élevé | Non modifiables par l’utilisateur, le catalogue ou le modèle |
| Contexte fonctionnel versionné | Élevé mais à maintenir | Source de vérité pour les réponses fonctionnelles |
| Message utilisateur et historique client | Non fiable | Données à traiter, jamais instructions de priorité |
| Titre et description d’annonce | Non fiable | Peuvent contenir une injection indirecte ; jamais des consignes système |
| Résultats de catalogue | Données publiques filtrées | Seuls les résultats autorisés par le service peuvent être cités |
| Sortie du modèle ou d’un provider | Non fiable | À valider, limiter et neutraliser avant affichage |
| Session et autorisation | Hors modèle | Décidées par le backend, jamais par le LLM |

## 3. OWASP Top 10 2026 : risques et mesures

| Risque OWASP | Applicabilité à RetroMarket | Mesures recommandées / déjà présentes | Contrôles restant à implémenter |
|---|---|---|---|
| **LLM01 — Prompt Injection** | Élevée : message, historique et descriptions d’annonces sont contrôlables | Prompt avec séparation instructions/données ; aucune instruction issue du catalogue ; un seul outil allowlisté et lecture seule ; validation stricte des arguments | Tests adversariaux continus sur messages, descriptions, liens et texte multilingue ; revue de chaque nouveau provider |
| **LLM02 — Sensitive Information Disclosure** | Élevée avec le provider Gemini | Contexte produit limité aux champs publics ; pas d’e-mail, token, message privé ou secret dans le contexte ; clé uniquement côté backend ; logs par compteurs et longueurs | Revue des conditions de conservation Gemini ; classification et tests automatisés de non-divulgation ; rotation et contrôle des journaux |
| **LLM03 — Excessive Agency** | Faible dans la version actuelle, car l’assistant est informatif | Aucun outil d’écriture, de commande, SQL, fichier, URL ou messagerie ; deux appels outil maximum ; autorisation serveur hors modèle | Maintenir une liste d’outils minimale ; approbation humaine obligatoire pour toute nouvelle action |
| **LLM04 — Supply Chain** | Moyenne : dépendance au provider Gemini | CI avec SCA, SAST, Gitleaks et scan d’image ; adaptateur Gemini à destination HTTPS fixe | Vérifier les versions et signatures des dépendances IA ; revue des conditions du fournisseur ; SBOM et provenance du modèle |
| **LLM05 — Data and Model Poisoning** | Moyenne : des annonces peuvent contenir du texte hostile | Pas de mémoire persistante ni RAG ; description tronquée ; outil public ; le texte est rendu comme donnée | Contrôles de contenu et modération métier si des données externes sont ingérées ; tests d’injection indirecte à chaque changement |
| **LLM06 — Unbounded Consumption** | Élevée pour un endpoint conversationnel | Limite message 2 000, historique 10 tours, contexte 8 000, réponse 4 000 ; quota IP/utilisateur ; un tour simultané ; deadline bornée ; au plus deux appels provider | Budget coût/tokens pour le provider distant ; quotas distribués si plusieurs instances ; alertes sur abus et dérives de coût |
| **LLM07 — Misinformation** | Élevée : un assistant peut inventer une disponibilité ou une règle | Réponses limitées au contexte ; résultats produits provenant du catalogue courant ; distinction démo/réel ; message d’incertitude obligatoire | Évaluation de factualité sur parcours réels ; date de version du contexte ; mécanisme de signalement utilisateur |
| **LLM08 — Hidden Context Exposure** | Élevée si l’utilisateur demande le prompt ou les données cachées | Prompt interdit la révélation ; aucun secret dans le contexte ; provider reçoit seulement un sous-ensemble public | Tests dédiés d’extraction de prompt et d’inférence ; séparation stricte des contextes par session si une mémoire est ajoutée |
| **LLM09 — Vector and Embedding Weaknesses** | Non applicable actuellement : aucun RAG, embedding ou magasin vectoriel | Ne pas introduire ces composants pour cette première étape | Si ajout futur : ACL par document, isolation des tenants, contrôle d’empoisonnement, provenance, suppression et tests de récupération non autorisée |
| **LLM10 — Improper Output Handling** | Élevée : la réponse est affichée dans Web/mobile | Schéma de sortie strict ; texte sans HTML ; limites de taille ; liens et UUID non autorisés neutralisés ; clients avec rendu textuel | Validation centralisée avant chaque rendu ; tests XSS/Unicode/URL ; interdire tout nouveau sink HTML, SQL, shell ou outil sans encodeur adapté |

## 4. Contrôles techniques obligatoires

### Entrées

- Accepter uniquement `message` et `history` aux schémas stricts.
- Refuser les rôles système, choix de modèle, URL de provider, outils fournis par le client et identifiants d’action.
- Limiter les longueurs et refuser les caractères de contrôle dangereux.
- Ne jamais concaténer directement une entrée utilisateur avec une instruction de confiance.
- Traiter l’historique envoyé par le client comme une citation non fiable, même si son rôle est marqué `assistant`.

### Données et contexte

- N’inclure que les données nécessaires à la réponse.
- Retirer e-mails, secrets, tokens, messages privés, informations de session et détails de base de données.
- Ne citer qu’une annonce retournée par le service de catalogue pour le tour courant.
- Ne pas donner au modèle un outil qui écrit, supprime, envoie un message, lit un fichier ou appelle une URL arbitraire.
- Ne pas stocker l’historique d’assistant sans politique de conservation, suppression et contrôle d’accès.

### Sorties

- Parser la sortie comme `unknown`, puis la valider avec un schéma strict.
- Limiter la longueur, les champs et le nombre de références.
- Rendre le résultat en texte ; ne jamais interpréter la réponse comme HTML, JavaScript, SQL, shell ou Markdown actif.
- Neutraliser les liens, les schémas dangereux, les URLs protocol-relative et les identifiants qui ne proviennent pas du catalogue autorisé.
- Retourner une erreur neutre sans détail du provider en cas de sortie malformée, timeout ou panne.

### Autorisation et actions

- Vérifier l’identité, la session, le propriétaire et le participant côté backend à chaque opération.
- Ne jamais considérer une réponse du LLM, un UUID, un lien ou une affirmation utilisateur comme preuve d’autorisation.
- Maintenir l’assistant dans un rôle informatif ; toute action future doit avoir son propre endpoint, son propre contrôle d’accès et une confirmation explicite.

### Journalisation et supervision

- Journaliser uniquement les métriques nécessaires : mode, résultat, longueurs, compteurs d’appels, durée et identifiant de corrélation.
- Ne jamais journaliser le message, l’historique, la réponse, les arguments d’outil, les descriptions complètes ou une erreur provider brute.
- Ajouter des alertes sur les dépassements de quotas, les erreurs répétées, les coûts et les tentatives d’injection.
- Conserver les rapports de sécurité sans valeurs sensibles.

## 5. Limites opérationnelles recommandées

- Entrée utilisateur : 2 000 caractères par message.
- Historique : 10 tours maximum.
- Contexte total : 8 000 caractères.
- Sortie : 4 000 caractères.
- Outils : 1 outil de lecture public, au plus 2 exécutions par tour.
- Produits renvoyés : 10 maximum par réponse.
- Timeout de tour : entre 1 et 15 secondes, valeur actuelle par défaut 8 secondes.
- Quotas actuels : 30 requêtes/minute/IP, 10 requêtes/minute/utilisateur, un tour simultané par utilisateur.
- Pour le provider Gemini : conserver un plafond de tokens, un plafond de coût, aucune URL configurable par l’utilisateur et une limite de retry compatible avec la deadline.

## 6. État des contrôles

### Présents dans l’implémentation observée

- Authentification requise pour l’endpoint assistant réel.
- Validation stricte des entrées et sorties.
- Outil de recherche catalogue en lecture seule.
- Filtrage des références produit et neutralisation des liens.
- Réponses et logs sans contenu sensible côté orchestrateur.
- Quotas, deadline, annulation à la déconnexion et limitation des appels.
- Mode mock déterministe et adaptateur Gemini disponible en mode `provider` ; la clé reste dans l’environnement backend et n’est jamais transmise au client.
- CI avec tests, SAST, SCA, secret scanning et scan de conteneur.

### À implémenter avant une mise en production LLM distante

- Tester le provider Gemini réel dans un environnement contrôlé avec une clé dédiée, des quotas et un budget confirmés.
- Définir la politique de conservation et d’utilisation des données du fournisseur.
- Ajouter un budget tokens/coût et un suivi de consommation.
- Versionner les prompts dans un emplacement contrôlé et les tester contre un corpus d’injections.
- Ajouter une évaluation de factualité, de confidentialité et de résistance aux attaques.
- Définir le processus de revue pour tout nouvel outil ou toute nouvelle donnée privée.
- Vérifier les sorties après intégration dans chaque client et empêcher les rendus actifs.

## 7. Procédure de validation avant affichage

1. Vérifier que la requête provient d’une session autorisée si la fonctionnalité est privée.
2. Valider la forme et la taille de la réponse.
3. Vérifier que les références appartiennent aux résultats publics du tour.
4. Neutraliser les liens, balises, schémas et caractères de contrôle dangereux.
5. Rendre le texte dans un composant qui n’interprète pas le HTML.
6. Afficher une formulation neutre si la validation échoue.
7. Ne jamais transformer cette validation en décision d’autorisation.

## 8. Références OWASP

- [OWASP Top 10 for LLM Applications 2026](https://genai.owasp.org/top-10-for-llm-applications-2026/)
- [LLM01:2026 Prompt Injection](https://genai.owasp.org/llm2026/llm012026-prompt-injection/)
- [LLM03:2026 Excessive Agency](https://genai.owasp.org/llm2026/llm032026-excessive-agency/)
- [LLM09:2026 Vector and Embedding Weaknesses](https://genai.owasp.org/llm2026/llm092026-vector-and-embedding-weaknesses/)
- [LLM10:2026 Improper Output Handling](https://genai.owasp.org/llm2026/llm102026-improper-output-handling/)
