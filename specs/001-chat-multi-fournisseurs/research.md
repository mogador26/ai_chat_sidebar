# Recherche technique — 001

| Sujet | Décision | Alternatives écartées |
|---|---|---|
| Manifest | MV3 avec `background.scripts` (event page) : Firefox ne supporte pas les service workers d'extension | Service worker (non supporté) |
| Permissions réseau | `optional_host_permissions: ["<all_urls>"]` + `permissions.request({origins:[scheme://hôte/*]})` par fournisseur. Le port est ignoré par Firefox. L'appel doit précéder tout `await` dans le clic | `host_permissions` à l'installation (trop large), CORS seul (échoue sur la plupart des API) |
| Streaming | `fetch` + `ReadableStream` + parseur SSE maison (décodage UTF-8 en flux, `\r\n`, annulation du lecteur) | `EventSource` (GET uniquement, pas d'en-têtes) |
| Anthropic depuis le navigateur | En-têtes `x-api-key`, `anthropic-version: 2023-06-01`, `anthropic-dangerous-direct-browser-access: true` | Proxy intermédiaire (contraire au principe I) |
| Ollama | CORS : `OLLAMA_ORIGINS="moz-extension://*"` ; un 403 local déclenche ce conseil | — |
| Rendu Markdown | Convertisseur maison (titres, listes, code, citations, tableaux, liens) → nœuds DOM | `marked` + sanitizer (dépendance, surface d'attaque) |
| Stockage tokens | `storage.local` en clair (documenté) | Chiffrement avec clé stockée au même endroit (faux sentiment de sécurité) |
| Raisonnement | Champs `reasoning`/`reasoning_content`, blocs Anthropic `thinking`, balises `<think>` | — |
| Tests sans Firefox | jsdom + faux serveurs HTTP exécutant les vraies pages | Test e2e Firefox (indisponible ici) |
