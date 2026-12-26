# Plan d'implémentation : Tableaux vers tableur

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/sheetwriter.js` (nouveau) : `parseNumber` (formats français et anglais, pourcentages), `toCsv`, `toOds` (`mimetype` en premier), `toXlsx` (chaînes en ligne, styles gras / pourcentage), `rowsFromTable` ; réutilise `zip` et `xmlEscape` de `lib/docwriter.js`.
- Barre latérale : barre « Tableau → CSV · ODS · XLSX » sous chaque tableau d'une réponse terminée (groupe nommé), téléchargement local.
- Aucune formule créée ; texte commençant par = + - @ préfixé dans le CSV.
