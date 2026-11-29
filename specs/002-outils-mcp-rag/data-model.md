# Modèle de données — 002

**McpServer** `{id, name, url, token, headers, transport: "auto"|"streamable"|"sse", enabled}`
**RemoteRag** `{id, name, description, url, token, headers, bodyTemplate, resultPath, enabled}`
**ToolDef** (mémoire) `{wireName, name, title, description, inputSchema, kind: "mcp"|"rag-local"|"rag-http", sourceId, sourceName, approvalKey}`
Clés d'approbation : `mcp:<serverId>:<tool>`, `rag:local`, `rag:<remoteId>`.
**Réglages** : `toolsEnabled`, `confirmTools`, `disabledTools[]`, `approvedTools[]`, `maxToolRounds`, `maxToolResultChars`, `ragCollectionIds[]`, `ragAutoInject`, `ragTopK`, `ragChunkSize`, `ragChunkOverlap`, `embedding {providerId, model}`.

## IndexedDB `ai-chat-rag`
- `collections` : `{id, name, createdAt, embedding: {providerId, model, dim} | null, chunkCount}`
- `documents` : `{id, collectionId, name, size, addedAt}` (index par collection)
- `chunks` : `{id, collectionId, docId, docName, idx, text, tokens, vec?: Float32Array normalisé}` (index par collection)
Suppression d'un document ou d'une collection : cascade sur les chunks (transaction unique).
