# Démarrage rapide — 002

**MCP** : Paramètres → Outils MCP → Ajouter → URL (ex. `https://exemple.org/mcp`) + token → Tester la connexion (liste des outils) → Enregistrer. Barre latérale : bouton Outils (badge = nombre d'outils actifs). Demander une tâche qui nécessite l'outil → carte de confirmation.
**RAG local** : Paramètres → RAG → créer une collection → importer un `.md` → barre latérale → Outils → cocher la collection → poser une question sur le contenu. Optionnel : configurer des embeddings (fournisseur + modèle) puis « Réindexer ».
**RAG distant** : Paramètres → RAG → Services distants → URL + modèle de corps → Tester.
**Automatique** : `npm test` (`mcp`, `rag`, `agent`, `sidebar`, `options`).
