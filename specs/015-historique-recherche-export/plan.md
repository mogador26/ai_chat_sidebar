# Plan d'implémentation : Historique — recherche plein texte et export

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/history.js` (pur, testé) : `fold` (accents, casse, ligatures œ/æ), `searchConversations` (tous les mots, titre + questions affichées + réponses ; résultats d'outils exclus ; extrait autour du premier mot, de préférence dans le message qui contient tous les mots), `toMarkdown`, `exportAll` (format `ai-chat-sidebar-conversations` v1), `download` (lien `blob:` temporaire : pas d'autorisation `downloads`).
- `sidebar.js` : panneau Historique — contenus chargés une fois à l'ouverture, recherche différée (150 ms) avec compteur annoncé (`role=status`), bouton d'export Markdown par conversation, « Exporter tout (JSON) ».

## Constitution
I OK (fichiers locaux, aucun réseau) · II OK (rendu texte) · III aucune permission · IV tests unitaires + intégration · V/VI OK.
