# Plan d'implémentation : Outils MCP et RAG

**Branche** : `002-outils-mcp-rag` | **Date** : 2026-10-27 | **Spec** : [spec.md](spec.md)

## Résumé
Client MCP maison (HTTP), registre d'outils unifié (MCP + `rag_search` + RAG HTTP), boucle d'agent avec confirmation, moteur RAG local (BM25 + embeddings optionnels) stocké dans IndexedDB.

## Contexte technique
**Langage** : JavaScript ES modules | **Dépendances** : aucune d'exécution
**Stockage** : `storage.local` (mcpServers, remoteRag, settings) ; IndexedDB `ai-chat-rag` v1 (collections, documents, chunks)
**Tests** : `node:test`, faux serveurs MCP (Streamable + SSE hérité), RAG HTTP, embeddings, `fake-indexeddb`
**Contraintes** : `unlimitedStorage` ; HTTP(S) seulement ; confirmations par défaut
**Échelle** : quelques milliers d'extraits (collection chargée en mémoire à la recherche)

## Vérification de la constitution
| Principe | Statut | Note |
|---|---|---|
| I | OK | Aucun envoi hors URLs configurées ; embeddings envoyés au fournisseur choisi par l'utilisateur |
| II | OK | Confirmation par défaut, résultats traités comme non fiables, endpoint SSE hérité same-origin |
| III | OK | Permission demandée par serveur au test/enregistrement |
| IV | OK | Tests mcp, rag, agent, sidebar, options |
| V | OK | Client MCP minimal (outils uniquement) plutôt qu'un SDK |

## Structure
```
lib/mcp.js        McpClient, StreamableHttpTransport, LegacySseTransport, mcpResultToText
lib/tools.js      ToolRegistry (refresh sérialisé, call, rag_search, RAG HTTP)
lib/agent.js      runAgent, buildSystemPrompt
lib/rag.js        tokenize, chunkText, BM25, cosinus, RRF
lib/ragdb.js      IndexedDB : collections, documents, chunks, search, reindexEmbeddings
lib/services.js   assemblage (registre, embedder, recherche)
sidebar/ (cartes d'outils, panneau Outils)   options/ (onglets MCP et RAG)
```

## Décisions clés
- Noms d'outils exposés : `slug(source)__slug(outil)`, uniques, ≤ 64.
- Schémas normalisés (`type: object`, `properties` présent, `$schema` retiré).
- `refresh()` sérialisé par file d'attente pour éviter des clients MCP en double.
- Injection RAG automatique ajoutée au prompt système sans être persistée.
- Fusion RRF plutôt que pondération de scores hétérogènes.

## Import ChromaDB
`lib/chroma.js` lit directement le format de fichier SQLite (B-arbres de tables, pages de débordement, enregistrements) plutôt que d'embarquer sql.js/WebAssembly : pas de dépendance, pas de `wasm-unsafe-eval` dans la CSP, 350 ms pour 193 Mo. Tables lues : `collections`, `segments`, `embeddings`, `embedding_metadata` (clé `chroma:document`). Validé contre une base réelle générée par chromadb 1.5.9 (`tests/fixtures/`). Limites : UTF-8 uniquement, fichier -wal non lu, vecteurs ignorés, versions Chroma < 0.4 (DuckDB/Parquet) non supportées.

## Suivi de complexité
| Écart | Raison | Alternative simple écartée |
|---|---|---|
| Deux transports MCP | Compatibilité avec serveurs anciens | Streamable seul : exclut des serveurs courants |
