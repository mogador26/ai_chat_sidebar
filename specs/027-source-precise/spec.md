# Spécification fonctionnelle : Source précise et limitation à certains documents

**Branche** : `027-source-precise` | **Créée** : 2026-12-12 | **Statut** : Implémentée
**Entrée** : « la citation [n] montre le passage exact surligné dans son contexte ; option pour limiter une question à certains documents »

## Scénarios utilisateur et tests

### User Story 1 — Voir le passage dans son contexte (P1)
1. Dans la liste « Sources », les mots de la recherche sont surlignés dans l'extrait cité.
2. « Voir dans le document » (documents de la base locale) ouvre le texte complet du document dans un panneau, le passage cité surligné et amené à l'écran ; navigation « passage précédent / suivant ».

### User Story 2 — Limiter aux documents choisis (P2)
1. Dans le panneau Outils, chaque collection active peut être dépliée pour cocher des documents : « Limiter cette conversation à ces documents ».
2. Tant que la limite est active, une puce « 📚 3 documents » s'affiche au-dessus de la saisie (retirable) ; la recherche automatique et l'outil de recherche documentaire ne renvoient que des extraits de ces documents.
3. La limite est propre à la conversation et enregistrée avec elle.

## Exigences
- **FR-001** : surlignage par éléments du DOM (jamais de HTML), insensible aux accents.
- **FR-002** : document supprimé depuis : « Voir dans le document » l'indique.

## Critères de réussite
- **SC-001** : depuis une citation, le passage est visible dans son document en 1 clic.
