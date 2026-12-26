# Plan d'implémentation : Prompts à variables

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/assistants.js` : `promptVariables` (`{nom}`, `{nom=défaut}`, `{nom:a|b}`, `{nom+}` ; une variable commence par une lettre, ce qui laisse JSON et code intacts ; variables prédéfinies exclues) et `fillPrompt` ; `expandPrompt` inchangé, appliqué ensuite.
- Barre latérale : `applyPrompt` ouvre un formulaire au-dessus de la saisie (étiquettes, focus sur le premier champ, Entrée / Ctrl+Entrée valide, Échap annule et rend le focus) ; la page ou la sélection jointe par `{page}` / `{sélection}` est demandée dans le même geste qu'avant.
- Paramètres : aide sur la syntaxe et liste des champs détectés pendant la saisie du prompt.
