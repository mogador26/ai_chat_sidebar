# Plan d'implémentation : Mode « documents uniquement »

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/grounding.js` (nouveau) : `relevantResults` (mots significatifs communs, racines de `sourceview.queryWords`), `STRICT_INSTRUCTIONS`, `noSourceAnswer`, `checkCitations` (phrases hors code, titres, tableaux, lignes de sources ; renvois [n] hors limites).
- `lib/agent.js` : option `strict` — recherche obligatoire ; sans extrait pertinent, message local (aucun appel) ; consigne ajoutée au prompt système ; outils limités aux outils documentaires ; contrôle des citations → `message.grounding` et événement `grounding`.
- Réglage `ragStrict` (panneau Outils) et par assistant (`ragStrict` : hérité / oui / non) ; envoi refusé sans collection cochée.
- Affichage sous la réponse (« ⚠ n phrases sans source », liste dépliable), restauré depuis l'historique.

## Constitution
II (extraits = données, contrôle local) · V (texte et liste, pas seulement de la couleur) — OK.
