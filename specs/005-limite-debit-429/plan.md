# Plan d'implémentation : Limite de débit (HTTP 429)

**Branche** : `005-limite-debit-429` | **Date** : 2026-10-31 | **Spec** : [spec.md](spec.md)

## Résumé
`lib/llm.js` expose `LLMError.status` et `retryAfterMs` (`parseRetryAfter`). `sidebar.js` intercepte les `LLMError` 429 dans `runTurn` et affiche une boîte d'attente (échéance + `setInterval` 1 s). La relance réutilise `retryTurn()` (historique conservé).

## Contexte technique
JS ES modules, aucune dépendance. Réglages : `rateLimitWaitSec` (180), `rateLimitAutoRetry` (false). Tests : `llm.test.js` (en-tête Retry-After), `sidebar.test.js` (attente, relance, auto, annulation) avec un mock qui renvoie N fois 429.

## Vérification de la constitution
I OK (aucune donnée supplémentaire) · II OK (textes via `textContent`) · III OK · IV OK · V OK · VI OK (message en français avec conseil)

## Décisions
- Échéance absolue `Date.now() + délai` plutôt que décrément : robuste aux minuteries ralenties.
- Relance non automatique par défaut : l'utilisateur garde la main sur la consommation de quota.
- Seul l'appel de chat est concerné (les erreurs de `/models` et embeddings restent des messages simples).

## Structure
```
lib/llm.js           LLMError.retryAfterMs, parseRetryAfter, describeError(429)
lib/storage.js       rateLimitWaitSec, rateLimitAutoRetry
sidebar/sidebar.js   showRateLimit, clearRateLimit (aussi appelé par renderConversation/renderWelcome/runTurn)
options/options.js   section « Limite de requêtes (HTTP 429) »
```
## Suivi de complexité
Aucun écart.
