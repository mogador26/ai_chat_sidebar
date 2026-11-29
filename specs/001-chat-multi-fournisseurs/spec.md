# Spécification fonctionnelle : Chat avec fournisseurs IA configurables

**Branche** : `001-chat-multi-fournisseurs` | **Créée** : 2026-10-27 | **Statut** : Implémentée (rétro-spécification)
**Entrée** : « une extension Firefox permettant d'effectuer un chat, de configurer et ajouter des URLs d'API IA/LLM avec un token associé, de lister les modèles et de les choisir »

## Scénarios utilisateur et tests *(obligatoire)*

### User Story 1 — Configurer un fournisseur IA (Priorité : P1)
L'utilisateur ajoute un fournisseur en saisissant une URL d'API et un token, vérifie la connexion et obtient la liste des modèles.

**Pourquoi** : sans fournisseur, rien n'est utilisable.
**Test indépendant** : ajouter un faux serveur compatible OpenAI, cliquer « Tester et charger les modèles », voir la liste.

**Scénarios d'acceptation**
1. **Étant donné** la page de paramètres, **quand** l'utilisateur choisit un préréglage (OpenAI, Anthropic, Mistral, Groq, OpenRouter, Gemini, Ollama, LM Studio) ou « Personnalisé », **alors** le nom, le type d'API et l'URL de base sont pré-remplis et modifiables.
2. **Étant donné** une URL et un token valides, **quand** il teste la connexion, **alors** Firefox demande l'accès à ce serveur, la liste des modèles s'affiche et le fournisseur est enregistré.
3. **Étant donné** un token invalide, **quand** il teste, **alors** le message invite à vérifier le token (pas d'exception brute).
4. **Étant donné** une URL `http://` vers un hôte non local, **quand** il saisit un token, **alors** un avertissement signale l'envoi en clair.
5. **Étant donné** plusieurs fournisseurs, **quand** il en supprime un, **alors** une confirmation en deux étapes est requise.

### User Story 2 — Discuter avec un modèle (Priorité : P1)
L'utilisateur écrit un message dans la barre latérale et lit la réponse au fil de l'eau.

**Test indépendant** : envoyer « Bonjour » à un serveur simulé qui diffuse « Voici **gras** » et vérifier le rendu progressif et la sauvegarde.

**Scénarios d'acceptation**
1. **Quand** l'utilisateur envoie un message (Entrée), **alors** la réponse s'affiche en continu avec rendu Markdown (gras, listes, code avec bouton « Copier »).
2. **Quand** il clique sur Stop ou appuie sur Échap, **alors** la génération s'arrête et le texte partiel est conservé.
3. **Quand** il demande de régénérer, **alors** la dernière réponse est refaite avec le fournisseur et le modèle actuellement sélectionnés.
4. **Quand** le modèle émet du raisonnement (`<think>` ou champ dédié), **alors** il apparaît dans un bloc repliable séparé de la réponse.
5. **Quand** la réponse contient du HTML, **alors** il est affiché comme texte inerte.
6. **Étant donné** qu'aucun fournisseur n'est configuré, **quand** il tente d'envoyer, **alors** un écran d'accueil l'oriente vers les paramètres.

### User Story 3 — Lister et choisir le modèle (Priorité : P1)
Dans la barre latérale, l'utilisateur choisit le fournisseur puis le modèle dans une liste déroulante, actualisable depuis l'API, avec saisie libre possible.

**Scénarios d'acceptation**
1. **Étant donné** un fournisseur avec des modèles connus, **alors** la liste déroulante les affiche, plus l'entrée « Autre modèle… ».
2. **Quand** il clique sur ↻, **alors** la liste est rechargée depuis l'API (`/models`) et mémorisée.
3. **Quand** il choisit un modèle, **alors** celui-ci est utilisé pour les messages suivants et mémorisé par fournisseur et par conversation.
4. **Quand** il choisit « Autre modèle… » et saisit un nom suivi d'Entrée, **alors** ce nom devient le modèle courant (Échap annule).
5. **Étant donné** une API sans point `/models`, **alors** un message l'indique et la saisie libre reste possible.

### User Story 3 bis — Changer de fournisseur (Priorité : P1)
**Scénarios d'acceptation**
1. **Quand** l'utilisateur choisit un autre fournisseur, **alors** la sélection est conservée (y compris pendant une conversation en cours) et la liste de modèles affichée est celle de ce fournisseur.
2. **Étant donné** un fournisseur dont la liste est inconnue, **alors** elle est chargée depuis son API (avec demande d'autorisation) ; un refus ou une erreur est signalé et la saisie libre reste possible.
3. **Alors** le dernier modèle utilisé avec ce fournisseur (sinon son modèle par défaut, sinon le premier de la liste) est présélectionné, et la conversation, ainsi que les réglages, pointent vers le nouveau fournisseur : le message suivant lui est envoyé.

### User Story 4 — Retrouver ses conversations (Priorité : P2)
Les conversations sont sauvegardées, listées avec recherche, restaurées à la réouverture et supprimables.

**Scénarios d'acceptation**
1. **Quand** la barre latérale est rouverte, **alors** la dernière conversation est restaurée.
2. **Quand** l'utilisateur ouvre l'historique et tape un mot, **alors** la liste est filtrée.
3. **Quand** il supprime une conversation, **alors** elle disparaît de l'historique.

### User Story 5 — Sauvegarder / transférer sa configuration (Priorité : P3)
Export JSON de la configuration **sans** tokens par défaut ; import qui conserve les tokens locaux.

### Cas limites
- Réponse d'erreur HTTP (401, 403 local → indice `OLLAMA_ORIGINS`, 404 → vérifier l'URL, réseau → vérifier le serveur).
- Flux SSE interrompu ou coupé en milieu d'événement ; fins de ligne `\r\n`.
- Historique contenant des appels d'outils sans résultat (réparé avant envoi).
- Barre latérale fermée pendant une réponse : la réponse en cours est perdue *(voir FR-014)*.

## Exigences *(obligatoire)*

### Exigences fonctionnelles
- **FR-001** : L'utilisateur MUST pouvoir enregistrer plusieurs fournisseurs, chacun avec nom, type d'API (compatible OpenAI ou Anthropic), URL de base, token, modèle par défaut et en-têtes additionnels.
- **FR-002** : Le système MUST fonctionner avec toute API compatible OpenAI (`/chat/completions`, `/models`, `/embeddings`) et avec l'API Anthropic (`/v1/messages`).
- **FR-003** : Le token MUST être saisi dans un champ masqué (avec bouton afficher/masquer) et n'être envoyé qu'à l'URL de son fournisseur.
- **FR-004** : Le système MUST demander à Firefox l'autorisation d'accès à l'origine du fournisseur au moment de la configuration.
- **FR-005** : Les réponses MUST être diffusées en continu (SSE) avec possibilité d'arrêt.
- **FR-006** : Le rendu MUST supporter le Markdown courant sans jamais interpréter de HTML ; seuls les liens `http(s)`/`mailto` sont cliquables ; les images deviennent des liens.
- **FR-007** : Le système MUST lister les modèles via l'API, mémoriser la liste, permettre le choix et la saisie libre.
- **FR-007 bis** : Un changement de fournisseur MUST mettre à jour la conversation et les réglages avant tout nouveau rendu des sélecteurs, afficher la liste de modèles du nouveau fournisseur et la charger depuis l'API si elle est inconnue.
- **FR-007 ter** : La liste « Modèle » du chat MUST ne proposer que des modèles de génération de texte (nature lue dans la réponse de `/models` — `type`, `task`, `capabilities` — sinon déduite du nom) ; un modèle d'embeddings, de reranking, audio ou image ne MUST jamais être choisi automatiquement, y compris comme « modèle par défaut ». Une erreur « wrong type » de la passerelle MUST être expliquée.
- **FR-008** : Le modèle choisi MUST être mémorisé par fournisseur et rattaché à la conversation.
- **FR-009** : Les conversations MUST être persistées localement, listées avec recherche, restaurées, supprimables (une ou toutes).
- **FR-010** : Un prompt système, une température (optionnelle) et une longueur maximale de réponse MUST être configurables.
- **FR-011** : Les erreurs MUST être traduites en messages actionnables (voir constitution VI).
- **FR-012** : L'export MUST exclure tokens et en-têtes sensibles par défaut ; l'import MUST conserver les tokens locaux.
- **FR-013** : Le chat MUST pouvoir s'ouvrir dans la barre latérale (bouton, `Alt+Maj+Y`) ou dans un onglet.
- **FR-014** : *[À CLARIFIER : poursuivre la génération en arrière-plan quand la vue est fermée ?]* — non implémenté, limite documentée.

### Entités clés
- **Fournisseur** : identité, type, URL, token, en-têtes, modèle par défaut, liste de modèles connue.
- **Conversation** : titre, fournisseur, modèle, messages ordonnés (utilisateur / assistant / outil).
- **Réglages** : prompt système, paramètres de génération, options d'outils et de RAG.

## Critères de réussite *(obligatoire)*
- **SC-001** : Un nouvel utilisateur ajoute un fournisseur et envoie son premier message en moins de 2 minutes.
- **SC-002** : Le premier fragment de réponse s'affiche dès sa réception, sans attendre la fin de la génération.
- **SC-003** : 100 % des erreurs d'API testées (401, 403, 404, réseau) produisent un message avec une piste de correction.
- **SC-004** : Aucun token n'apparaît dans l'export par défaut ni dans les journaux.
