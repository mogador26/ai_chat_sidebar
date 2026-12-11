# Spécification fonctionnelle : Prompts personnels (commandes /) et assistants

**Branche** : `016-prompts-et-assistants` | **Créée** : 2026-12-11 | **Statut** : Implémentée
**Entrée** : « bibliothèque de prompts personnels avec commandes / et variables {sélection}, {page}, {date} ; assistants : prompt système, modèle, outils et collections enregistrés par usage et choisis en un clic »

## Scénarios utilisateur et tests

### User Story 1 — Commandes / (P1)
1. **Quand** l'utilisateur tape `/` en début de saisie, **alors** une liste de ses prompts s'affiche, filtrée au fil de la frappe, utilisable au clavier (↑ ↓ Entrée Tab Échap) et au lecteur d'écran.
2. **Quand** il choisit un prompt, **alors** son texte est inséré dans la saisie (non envoyé) avec les variables remplacées : `{date}`, `{heure}`, `{saisie}` (texte tapé après la commande) ; `{sélection}` / `{page}` joignent la sélection ou la page comme contexte (même mécanisme et mêmes protections que le bouton « Page »).
3. Les prompts se créent, modifient et suppriment dans Paramètres → Prompts et assistants ; quatre exemples sont fournis.

### User Story 2 — Assistants (P1)
1. Un assistant regroupe : nom, emoji, prompt système, fournisseur et modèle (facultatifs), collections documentaires, recherche web (hériter / activée / désactivée), serveurs MCP autorisés (tous ou une liste).
2. Un sélecteur dans l'en-tête du chat choisit l'assistant en un clic ; « Par défaut » = réglages généraux.
3. Le choix s'applique au tour suivant ; la conversation retient son assistant.

### Cas limites
- Assistant dont le fournisseur a été supprimé : le fournisseur courant est gardé, une notice le signale.
- Commande inconnue : texte laissé tel quel.

## Exigences
- **FR-001** : prompts et assistants stockés localement, exportés avec la configuration.
- **FR-002** : aucun envoi automatique d'un prompt : l'utilisateur relit.
- **FR-003** : un assistant ne peut qu'**ajouter des restrictions** de sécurité (il ne désactive jamais la confirmation des outils).

## Critères de réussite
- **SC-001** : passer d'un usage à un autre (prompt, modèle, collections) en 1 clic.
