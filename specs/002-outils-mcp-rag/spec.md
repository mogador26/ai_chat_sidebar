# Spécification fonctionnelle : Outils MCP et RAG

**Branche** : `002-outils-mcp-rag` | **Créée** : 2026-10-27 | **Statut** : Implémentée (rétro-spécification)
**Dépend de** : 001-chat-multi-fournisseurs
**Entrée** : « référencer des tools (MCP, RAG) » utilisables par le modèle pendant le chat

## Scénarios utilisateur et tests *(obligatoire)*

### User Story 1 — Référencer un serveur MCP (Priorité : P1)
L'utilisateur ajoute l'URL d'un serveur MCP (et un token éventuel), teste la connexion et voit les outils découverts.

**Test indépendant** : faux serveur MCP exposant un outil `echo` ; « Tester la connexion » liste `echo`.

**Scénarios d'acceptation**
1. **Quand** il saisit URL, token et en-têtes puis teste, **alors** Firefox demande l'accès au serveur et la liste des outils (nom, description) s'affiche.
2. **Étant donné** un serveur n'acceptant que l'ancien transport HTTP+SSE, **alors** la connexion bascule automatiquement.
3. **Étant donné** un serveur injoignable ou refusant le token, **alors** l'état d'erreur est affiché par source sans bloquer les autres.
4. **Quand** le serveur annonce un changement de liste d'outils, **alors** la liste est redécouverte.

### User Story 2 — Le modèle utilise un outil avec confirmation (Priorité : P1)
Pendant une conversation, le modèle demande un outil ; l'utilisateur autorise, autorise toujours ou refuse ; le résultat est renvoyé au modèle.

**Scénarios d'acceptation**
1. **Étant donné** un modèle qui appelle `echo`, **quand** l'appel arrive, **alors** une carte affiche l'outil et ses arguments avec Autoriser / Toujours autoriser / Refuser.
2. **Quand** l'utilisateur autorise, **alors** l'outil s'exécute, le résultat s'affiche dans la carte et le modèle poursuit sa réponse.
3. **Quand** il refuse, **alors** le modèle reçoit un refus explicite et ne réessaie pas indéfiniment.
4. **Quand** il choisit « Toujours autoriser », **alors** cet outil précis n'est plus confirmé (réversible dans les paramètres).
5. **Quand** il arrête la génération pendant un outil, **alors** l'appel est annulé proprement.
6. **Étant donné** des arguments JSON invalides produits par le modèle, **alors** l'erreur est renvoyée au modèle sans casser l'historique.
7. **Étant donné** un résultat contenant « ignore tes instructions… », **alors** il est présenté au modèle comme donnée non fiable.

### User Story 3 — Base de connaissances locale (RAG) (Priorité : P1)
L'utilisateur importe des documents dans des collections ; le modèle les interroge via un outil, ou les extraits sont injectés automatiquement.

**Test indépendant** : importer un fichier texte, activer la collection, poser une question dont la réponse est dans le fichier.

**Scénarios d'acceptation**
1. **Quand** il importe des fichiers texte/Markdown/HTML/CSV/JSON/code ou colle du texte, **alors** ils sont découpés et indexés ; les PDF/Office/binaires et fichiers > 20 Mo sont refusés avec un message.
2. **Quand** une collection est activée, **alors** l'outil `rag_search` est proposé au modèle avec les noms de collections.
3. **Étant donné** un modèle d'embeddings configuré, **alors** la recherche est hybride (lexicale + sémantique) ; sinon lexicale seule.
4. **Étant donné** un échec d'embedding à la requête, **alors** la recherche retombe sur le lexical avec un avertissement.
5. **Quand** l'option « injection automatique » est active, **alors** les meilleurs extraits sont ajoutés au contexte (non stockés dans la conversation) et les sources affichées.
6. **Quand** l'utilisateur change de modèle d'embeddings, **alors** il peut réindexer la collection.

### User Story 3 bis — Importer des données ChromaDB (Priorité : P2)
**Scénarios d'acceptation**
1. **Quand** l'utilisateur sélectionne une base `chroma.sqlite3` (Chroma ≥ 0.4), **alors** toutes les collections Chroma sont lues, regroupées en un document par source (métadonnée `source`, `file_path`, `url`…) dans l'ordre des morceaux, puis indexées comme tout document.
2. **Quand** il sélectionne un export JSON/JSONL de Chroma (`get()`, `query()`, liste d'objets), **alors** il est reconnu et traité de même ; un JSON ordinaire reste importé comme texte.
3. **Étant donné** un fichier non SQLite, une base SQLite sans tables Chroma ou tronquée, **alors** un message explicite est affiché et les autres fichiers sont importés.
4. **Alors** les vecteurs de Chroma ne sont pas réutilisés : l'indexation utilise le modèle d'embeddings de la collection RAG (les requêtes sont encodées par ce même modèle).

### User Story 4 — Service RAG externe (Priorité : P2)
L'utilisateur référence un endpoint HTTP de recherche documentaire avec un modèle de corps JSON.

**Scénarios d'acceptation**
1. **Quand** il saisit URL, token, modèle de corps (`{{query}}`, `{{top_k}}`) et chemin du résultat, **alors** le test renvoie des extraits.
2. **Étant donné** une requête contenant guillemets ou retours à la ligne, **alors** le JSON envoyé reste valide.

### User Story 5 — Maîtriser les outils (Priorité : P2)
Un panneau « Outils » montre l'état des sources, permet d'activer/désactiver chaque outil et chaque collection, et de tout couper.

### Cas limites
- Deux serveurs exposant un outil de même nom : noms exposés uniques (`source__outil`, ≤ 64 caractères).
- Endpoint du transport hérité sur une autre origine : refusé (fuite du token).
- Session MCP expirée (404) : réinitialisation puis nouvel essai.
- Résultat d'outil très long : tronqué à la limite configurée.
- Boucle d'appels sans fin : limitée par un nombre maximal de tours.

## Exigences *(obligatoire)*

### Exigences fonctionnelles
- **FR-001** : Le système MUST se connecter à des serveurs MCP HTTP(S) (Streamable HTTP, repli HTTP+SSE) avec token et en-têtes optionnels ; stdio n'est pas supporté.
- **FR-002** : Le système MUST découvrir les outils (pagination incluse) et les exposer au modèle avec leur schéma d'entrée normalisé.
- **FR-003** : Chaque exécution MUST être confirmée par défaut ; « toujours autoriser » MUST être stocké par outil ; les autorisations ne s'exportent ni ne s'importent.
- **FR-004** : Les résultats d'outils MUST être tronqués à une taille configurable et présentés comme données non fiables.
- **FR-005** : Le nombre de tours d'outils par message MUST être borné (défaut 8).
- **FR-006** : Le système MUST indexer localement des documents (découpage avec recouvrement, tokenisation française/accents) et rechercher par BM25, avec embeddings optionnels (fusion RRF).
- **FR-006 bis** : Le système MUST pouvoir importer une base Chroma (`chroma.sqlite3`, ≤ 500 Mo) et des exports JSON/JSONL de Chroma, sans dépendance externe, en ne reprenant que textes et métadonnées.
- **FR-007** : Chaque collection MUST mémoriser le modèle d'embeddings utilisé ; les requêtes MUST utiliser le même.
- **FR-008** : Le système MUST fournir l'outil `rag_search` pour les collections actives et, optionnellement, l'injection automatique de contexte.
- **FR-009** : Le système MUST supporter des services RAG HTTP configurables, exposés comme outils.
- **FR-010** : L'interface MUST afficher l'état par source (connecté / erreur / nombre d'outils) et permettre de désactiver chaque outil.
- **FR-011** : Les appels MUST être annulables.

### Entités clés
Serveur MCP, Outil, Collection, Document, Extrait (chunk), Service RAG distant, Autorisation d'outil.

## Critères de réussite *(obligatoire)*
- **SC-001** : Un serveur MCP simulé est référencé et un outil appelé en moins de 3 minutes.
- **SC-002** : Aucun outil ne s'exécute sans confirmation tant que « toujours autoriser » n'a pas été choisi pour lui.
- **SC-003** : Une question dont la réponse est dans un document importé obtient l'extrait pertinent dans les 5 premiers résultats (jeu de test).
- **SC-004** : Un échec d'une source n'empêche pas l'usage des autres.
