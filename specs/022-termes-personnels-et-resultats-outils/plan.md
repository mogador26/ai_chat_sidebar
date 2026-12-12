# Plan d'implémentation : Termes personnels et contrôle des résultats d'outils

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/redact.js` : type `term` (marqueur `[TERME n]`) ; `compileTerms(list)` → expressions insensibles à la casse et aux accents (classes de caractères accentués), limitées aux mots entiers (`(?<![\p{L}\p{N}])…(?![\p{L}\p{N}])`), motifs `/…/` validés seuls puis encadrés, refus des termes de moins de 3 caractères ; `findSensitive(text, { terms })` traite les termes en premier ; normalisation « pliée » pour qu'une variante d'écriture reçoive le même marqueur.
- `lib/agent.js` : option `protect(text)` appliquée aux résultats d'outils (le message garde `display` = original pour la carte, `content` = version masquée pour le modèle) et au bloc d'extraits injectés ; événement `protected` (notice).
- `sidebar.js` : termes utilisés par le bandeau (014) et le masquage ; `toolProtector()` actif si l'option est cochée (mêmes exemptions que 014).
- Réglages `redactTerms`, `redactToolResults` ; Paramètres → Général → Données sensibles (zone de saisie, erreurs signalées).

## Constitution
I/II renforcés · III–VI OK · IV : tests unitaires (casse, accents, mots entiers, motifs, erreurs) et intégration (question + résultat d'outil).
