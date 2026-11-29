# Tâches : Outils MCP et RAG

**Entrées** : `specs/002-outils-mcp-rag/` | **Prérequis** : feature 001 | Statut : réalisées sauf mention
## Phase 1 : Fondations
- [x] T001 Tests puis `lib/rag.js` : tokenisation (accents, mots vides, pluriels), découpage avec recouvrement, BM25, cosinus, RRF
- [x] T002 Tests puis `lib/ragdb.js` : IndexedDB, CRUD collections/documents, recherche multi-collections, réindexation, transactions annulées en cas d'erreur
- [x] T003 Tests puis `lib/mcp.js` : Streamable HTTP (JSON et SSE), session, expiration, ping, pagination, timeouts, annulation
- [x] T004 Repli HTTP+SSE hérité avec contrôle de même origine (+ test de non-fuite du token)
- [x] T005 `lib/tools.js` : registre, noms uniques, schémas normalisés, refresh sérialisé, `rag_search`, RAG HTTP
- [x] T006 `lib/agent.js` : boucle, confirmation, tours max, annulation, injection RAG, note de sécurité
## Phase 2 : US1 — Serveurs MCP (P1)
- [x] T007 [US1] Onglet « Outils MCP » : formulaire, test de connexion avec liste d'outils, permission synchrone
## Phase 3 : US2 — Exécution avec confirmation (P1)
- [x] T008 [US2] Test sidebar : carte, Autoriser / Toujours / Refuser, résultat renvoyé au modèle
- [x] T009 [US2] Cartes d'outils et approbation inline ; stockage de `approvedTools`
## Phase 4 : US3 — RAG local (P1)
- [x] T010 [US3] Onglet RAG : import (texte, MD, HTML nettoyé via DOMParser, code), refus PDF/Office/binaire/>20 Mo, collage de texte
- [x] T011 [US3] Embeddings : configuration, test, mémorisation par collection, repli BM25 avec avertissement, réindexation
- [x] T012 [US3] Panneau Outils : activation des collections et de l'injection automatique
- [x] T012b [US3bis] Test sur base Chroma réelle puis `lib/chroma.js` (lecteur SQLite, export JSON/JSONL, regroupement par source) ; branchement dans l'import des options (sélecteur `.sqlite3/.db/.jsonl`, 500 Mo max)
- [ ] T012c *(évolution possible)* Lecture du fichier `-wal`, Chroma < 0.4, import des vecteurs lorsque le modèle d'embeddings est identique

## Phase 5 : US4/US5 (P2)
- [x] T013 [US4] RAG distant : modèle de corps, chemin du résultat, test
- [x] T014 [US5] Panneau Outils : état par source, activation par outil, interrupteur global
## Phase 6 : Finition
- [x] T015 Revue de sécurité : absence d'`innerHTML`/`eval`, aucun token journalisé
- [ ] T016 Valider dans Firefox avec un vrai serveur MCP et un vrai CORS — **non vérifié automatiquement**
- [ ] T017 *(évolution possible)* Support des ressources/prompts MCP et d'un pont stdio — hors périmètre actuel
## Dépendances
T001–T006 avant les interfaces ; T004 après T003 ; T008 après T005–T006.
