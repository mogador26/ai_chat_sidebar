# Plan d'implémentation : Mode popup

**Branche** : `004-mode-popup` | **Date** : 2026-10-27 | **Spec** : [spec.md](spec.md)

## Résumé
Pas de `default_popup` au manifeste (sinon `action.onClicked` ne se déclenche jamais). Le script de fond appelle `action.setPopup({popup})` selon `settings.openMode` ; la même page `sidebar/sidebar.html` est réutilisée avec `?mode=popup`, qui ajoute la classe `popup` au `<body>`.

## Contexte technique
**Langage** : JS | **Stockage** : `settings.openMode` | **Tests** : `tests/background.test.js` (API `browser` simulée), `sidebar.test.js` (classe `popup`)
**Contraintes** : `setPopup` n'est pas persistant entre sessions pour une event page → réappliqué à chaque réveil, `onStartup` et `onInstalled`

## Vérification de la constitution
I OK (aucune donnée) · II OK · III OK (aucune permission ajoutée) · IV OK · V OK (une page, deux présentations)

## Structure
```
background.js        applyOpenMode(), onClicked (toggle / open / onglet)
sidebar/sidebar.js   classe .popup si ?mode=popup     sidebar/sidebar.css   body.popup {480×580}
options/options.js   sélecteur « Affichage »
tests/background.test.js
```

## Suivi de complexité
Aucun écart.
