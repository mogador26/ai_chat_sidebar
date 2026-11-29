# Contrats — adaptateurs LLM

## Interface interne (`lib/llm.js`)
- `chat(provider, { model, system, messages, tools, temperature, maxTokens, signal, onText, onReasoning })` → `{ text, reasoning, toolCalls[], finishReason, aborted? }`
- `listModels(provider, { signal })` → `string[]`
- `embed(provider, model, texts[], { signal })` → `number[][]` (OpenAI-compatible uniquement)
- `describeError(error, provider)` → message utilisateur
- `normalizeHistory(messages)` → historique valide pour l'envoi

## OpenAI-compatible
| Opération | Requête |
|---|---|
| Chat | `POST {baseUrl}/chat/completions` `Authorization: Bearer <token>` corps `{model, messages, stream:true, tools?, temperature?}` ; réponse SSE `choices[0].delta.{content, reasoning_content, tool_calls[]}` terminée par `[DONE]` |
| Modèles | `GET {baseUrl}/models` → `{data:[{id}]}` |
| Embeddings | `POST {baseUrl}/embeddings` `{model, input[]}` → `{data:[{embedding}]}` |

## Anthropic
| Opération | Requête |
|---|---|
| Chat | `POST {baseUrl}/v1/messages` en-têtes `x-api-key`, `anthropic-version: 2023-06-01`, `anthropic-dangerous-direct-browser-access: true` ; corps `{model, system, messages, max_tokens, stream:true, tools?}` ; événements `content_block_start/delta/stop`, `message_delta` |
| Modèles | `GET {baseUrl}/v1/models` |
Les résultats d'outils consécutifs sont fusionnés en un seul message `user` de blocs `tool_result`.

## Erreurs → messages
401 → « vérifiez le token » ; 403 sur hôte local → conseil `OLLAMA_ORIGINS` ; 404 → « vérifiez l'URL de base » ; `TypeError` → « connexion impossible / accès non autorisé ».
