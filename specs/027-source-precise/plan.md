# Plan d'implémentation : Source précise et limitation à certains documents

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/sourceview.js` (pur, testé) : `queryWords` (mots significatifs, mots vides écartés, racine approximative : pluriels et terminaisons courantes), `highlightParts` (correspondance texte plié ↔ original, ligatures comprises), `mergeChunks` (retire le chevauchement entre extraits consécutifs pour reconstituer le texte).
- `lib/ragdb.js` : résultats avec `docId` ; `search({ docIds })` filtre les candidats avant classement (BM25 et vecteurs) ; `documentChunks(docId)`.
- `lib/tools.js` / `lib/agent.js` : chaque source garde `query`, `docId`, `idx` ; `registry.docFilter` appliqué à `rag_search`.
- `sidebar.js` : extraits surlignés (`<mark>`), bouton « Voir dans le document » → panneau « Document cité » (texte reconstitué, passage cité encadré et amené à l'écran, passages précédent / suivant contenant les mots) ; sous chaque collection active du panneau Outils, liste à cocher « Limiter cette conversation à certains documents » ; `conv.docFilter` + puce « 📚 N document(s) seulement » ; filtre transmis à l'injection automatique et à l'outil.
- `history.js` : `fold` corrigé (ligatures en majuscules).

## Constitution
I–VI OK (local, aucun HTML, aucune permission).
