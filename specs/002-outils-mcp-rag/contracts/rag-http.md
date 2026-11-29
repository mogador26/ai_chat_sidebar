# Contrat — service RAG HTTP

**Requête** : `POST <url>` `Content-Type: application/json` ; `Authorization: Bearer <token>` si token et pas d'en-tête équivalent.
**Corps** : `bodyTemplate` (défaut `{"query": "{{query}}", "top_k": {{top_k}}}`) après substitution : `{{query}}` est échappée comme chaîne JSON (sans guillemets), `{{top_k}}` est un entier (1–20). Le résultat doit être un JSON valide, sinon erreur explicite.
**Réponse** : JSON ; `resultPath` (ex. `data.items`) sélectionne le tableau. Chaque élément : chaîne, ou objet dont le premier champ texte parmi `text, content, chunk, snippet, document, page_content, body` est utilisé, sinon JSON brut. Réponse non JSON : texte brut.
**Erreurs** : statut non 2xx → `HTTP <code> : <début du corps>`. Délai max. 60 s.

# Contrat — outil `rag_search` (local)
Entrée : `{query: string (requis), collection?: enum(noms des collections actives), top_k?: 1..20}`
Sortie : `[n] <document> (collection : <nom>)\n<extrait>` séparés par une ligne vide, ou « Aucun résultat. » ; avertissements éventuels entre parenthèses.
