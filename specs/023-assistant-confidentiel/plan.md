# Plan d'implémentation : Assistant confidentiel

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/assistants.js` : champ `localOnly` ; `effectiveSettings` → `localOnly: true`, `webSearchEnabled: false` ; `applyAssistantToConfig` ne garde que les serveurs MCP et services RAG à adresse locale (`isLocalUrl`, même définition que l'exemption de 014).
- `lib/services.js` : à la **recherche**, un modèle d'embeddings distant est écarté (erreur → recherche lexicale signalée par `ragdb`) ; l'indexation dans les paramètres n'est pas concernée.
- `sidebar.js` : `send()` bloque avant tout envoi si le fournisseur est distant (le résumé 017 et les outils passent par `send`) ; badge `#local-badge` (« 🔒 Local », « 🔒 Local requis », ou « local » discret hors assistant confidentiel).
- `options.js` : case « Confidentiel — local uniquement », avertissement sans fournisseur local, refus d'un fournisseur distant choisi pour l'assistant.

## Constitution
I renforcé · II OK · III aucune permission · IV tests unitaires + intégration · V/VI OK.
