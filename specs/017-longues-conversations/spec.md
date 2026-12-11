# Spécification fonctionnelle : Longues conversations

**Branche** : `017-longues-conversations` | **Créée** : 2026-12-11 | **Statut** : Implémentée
**Entrée** : « compteur de tokens, puis résumé automatique quand on approche la limite de contexte du modèle, plutôt qu'une erreur »

## Scénarios utilisateur et tests

### User Story 1 — Voir la place utilisée (P2)
1. Un compteur discret indique la taille estimée de la conversation envoyée au modèle et la limite du modèle (« ≈ 12 k / 128 k tokens ») ; il change de couleur au-delà de 80 %.

### User Story 2 — Ne pas tomber en erreur (P1)
1. **Étant donné** une conversation qui dépasse le seuil (80 % de la limite par défaut), **quand** l'utilisateur envoie un message, **alors** les messages les plus anciens sont résumés par le modèle avant l'envoi ; les derniers échanges restent intacts.
2. Une notice l'indique ; l'historique affiché et enregistré reste complet ; le résumé est consultable.
3. Si la conversation dépasse encore la limite (message unique énorme), un message clair l'explique au lieu d'une erreur du fournisseur.

## Exigences
- **FR-001** : limite de contexte : table de modèles connus, sinon 32 000 tokens ; valeur imposée réglable.
- **FR-002** : estimation locale (≈ 1 token pour 3,5 caractères) ; aucun appel supplémentaire sauf le résumé.
- **FR-003** : le résumé est demandé au même fournisseur que la conversation (aucune donnée ne part ailleurs) ; désactivable.
- **FR-004** : la coupure se fait sur une question de l'utilisateur (jamais entre un appel d'outil et son résultat).

## Critères de réussite
- **SC-001** : une conversation de 2× la limite aboutit sans erreur de contexte (test avec fournisseur simulé).
