# Spécification fonctionnelle : Historique — recherche plein texte et export

**Branche** : `015-historique-recherche-export` | **Créée** : 2026-12-11 | **Statut** : Implémentée
**Entrée** : « historique : recherche plein texte et export Markdown ou JSON »

## Scénarios utilisateur et tests

### User Story 1 — Retrouver une conversation par son contenu (P1)
1. **Quand** l'utilisateur tape dans la recherche de l'historique, **alors** les conversations dont le titre **ou un message** contient tous les mots cherchés apparaissent (sans tenir compte des accents ni de la casse), avec un extrait autour du premier mot trouvé.

### User Story 2 — Exporter (P1)
1. Chaque conversation de l'historique s'exporte en **Markdown** (lisible : titre, date, modèle, questions, réponses, sources citées, outils utilisés en résumé).
2. « Exporter toutes les conversations » produit un fichier **JSON** complet.
3. L'export est un téléchargement de fichier, sans autorisation supplémentaire, sans envoi réseau.

### Cas limites
- Conversation contenant des données masquées à l'envoi : l'export (local) contient les valeurs d'origine.
- Contexte de page joint : l'export montre la question et une référence à la page, pas le texte complet.

## Exigences
- **FR-001** : recherche locale insensible aux accents et à la casse, sur titres et contenus.
- **FR-002** : export Markdown par conversation, export JSON global (format `ai-chat-sidebar-conversations`, version 1).

## Critères de réussite
- **SC-001** : une conversation est retrouvée par un mot de sa 10ᵉ réponse.
