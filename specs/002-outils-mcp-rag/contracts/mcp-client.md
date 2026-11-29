# Contrat — client MCP (`lib/mcp.js`)

`new McpClient({url, token, headers, transport})` ; `connect()`, `listTools({signal, timeoutMs})` → `[{name,title?,description?,inputSchema}]`, `callTool(name, args, {signal})` → `{text, isError}`, `close()`, `onToolsChanged`.

## Streamable HTTP (2025-06-18)
1. `POST url` `initialize` (`Accept: application/json, text/event-stream`) → `Mcp-Session-Id` mémorisé, puis notification `notifications/initialized` ; en-tête `MCP-Protocol-Version` ensuite.
2. Réponses JSON ou SSE ; requêtes serveur `ping` → réponse automatique.
3. 404 avec session → réinitialisation et un nouvel essai (`McpSessionExpired`).
4. `DELETE url` à la fermeture (échec ignoré).
## Repli HTTP+SSE (hérité)
Déclenché sur 4xx hors 401/403/407/429. `GET url` flux SSE → événement `endpoint` ; l'URL doit avoir **la même origine**, sinon refus. Les requêtes partent en `POST endpoint`, les réponses arrivent sur le flux.
## Authentification
`Authorization: Bearer <token>` sauf si un en-tête `Authorization` est déjà fourni.
## Résultats
`content[]` texte → concaténé ; images/ressources → mention textuelle ; `isError` propagé ; `structuredContent` sérialisé si pas de texte.
