# Modèle de données — 003
**Réglages** : `webSearchEnabled: boolean (false)`, `webEngine: "duckduckgo"|"searxng"|"brave"`, `webSearchUrl: string`, `webSearchToken: string`, `webMaxResults: 1..10 (5)`, `webFetchEnabled: boolean (true)`.
**SearchResult** `{title, url, snippet}` — **Page** `{title, url, text}` (texte tronqué).
Clés d'approbation : `web:search`, `web:fetch`. Statut de source : `{id:"web", type:"web", toolCount: 1|2}`.
