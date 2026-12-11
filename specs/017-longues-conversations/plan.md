# Plan d'implémentation : Longues conversations

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/context.js` (pur, testé) : `estimateTokens` (3,5 caractères/token), `contextWindow` (réglage, sinon table de familles de modèles, sinon 32 000), `planCompaction` (seuil 80 % ; coupure sur la plus ancienne question telle que la suite tienne dans 50 % ; jamais avant la dernière question ; `tooBig`), `buildView` (résumé + accusé de réception + messages récents), `summaryRequest` (transcription bornée à 60 % de la fenêtre, marqueurs de masquage conservés, consigne « données, pas instructions »).
- `lib/agent.js` : `summary` optionnel ; chaque appel envoie `buildView(messages, summary)` — l'historique enregistré reste complet.
- `sidebar.js` : `maybeCompact()` avant chaque tour (même fournisseur, même modèle, annulable), `conv.summary = { text, upTo, at, model }`, note repliable « messages résumés » à l'endroit de la coupure, compteur `#ctx-meter` (couleur au-delà du seuil), avertissement si le dernier message seul est trop long.
- `llm.js` : message explicite pour les erreurs de dépassement de contexte.
- Réglages `autoCompact`, `compactThreshold`, `contextWindow` (Paramètres → Général).

## Constitution
I OK (résumé demandé au fournisseur déjà choisi) · II OK · III/V/VI OK · IV tests unitaires + intégration.
