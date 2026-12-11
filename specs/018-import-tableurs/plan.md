# Plan d'implémentation : Import des tableurs (.xlsx, .ods)

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/docextract.js` : `.xlsx` et `.ods` rejoignent les formats bureautiques (même lecteur ZIP + `DOMParser`, sans bibliothèque).
  - XLSX : `xl/workbook.xml` (noms et ordre des feuilles) + `xl/_rels/workbook.xml.rels` (chemins) + `xl/sharedStrings.xml` (chaînes partagées, lectures phonétiques exclues) ; cellules placées d'après leur référence (colonnes alignées), types `s`, `inlineStr`, `b` (VRAI/FAUX), `str`/`e`/nombres (dernière valeur calculée).
  - ODS : `table:table`, répétitions de lignes et de cellules (attributs dans l'espace de noms table) plafonnées — 256 colonnes, 50 000 lignes par feuille.
  - Sortie : `## Feuille : nom` puis une ligne par ligne non vide, cellules séparées par « | » ; note « N feuille(s), M ligne(s) » (+ feuilles tronquées).
- `options.js` : formats acceptés, message des anciens formats (.xls refusé par sa signature OLE).
- Fixtures produites par LibreOffice (valeurs de formules en cache) : `doc.xlsx`, `doc.ods`, `ancien.xls`.

## Constitution
I–VI OK (aucune dépendance, aucune permission).
