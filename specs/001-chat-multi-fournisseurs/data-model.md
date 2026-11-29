# Modèle de données — 001

## Provider (`storage.local.providers[]`)
| Champ | Type | Notes |
|---|---|---|
| id | string | généré |
| name | string | libellé affiché |
| type | `"openai"` \| `"anthropic"` | |
| baseUrl | string | sans `/` final ; `http(s)` |
| token | string | en clair ; sans retour ligne |
| headers | object | en-têtes additionnels (filtrés à l'export) |
| defaultModel | string | |
| models | string[] | dernière liste obtenue via `/models` |
| enabled | boolean | |

## Message (interne)
`{ role: "user"|"assistant"|"tool", content: string, reasoning?: string, toolCalls?: [{id,name,arguments,argumentsRaw,argsError?}], toolCallId?: string, name?: string, isError?: boolean, ts: number }`
Invariant : tout `toolCall` d'un message assistant a un message `tool` correspondant (sinon `normalizeHistory` en ajoute un).

## Conversation (`conv:<id>`) et index (`convIndex`)
`{ id, title, providerId, model, createdAt, updatedAt, messages[] }` ; l'index contient `{id,title,updatedAt}`.

## Settings (`storage.local.settings`)
Voir `DEFAULT_SETTINGS` : `activeProviderId`, `activeModel`, `modelByProvider{}`, `systemPrompt`, `temperature|null`, `maxTokens`, plus champs des features 002–004.
