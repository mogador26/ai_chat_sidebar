# pdf.js (Mozilla) — copie non modifiée

- Origine : paquet npm `pdfjs-dist`, version épinglée dans `package.json` (devDependencies), fichiers `build/pdf.min.mjs` et `build/pdf.worker.min.mjs`.
- Licence : Apache-2.0 (`LICENSE`).
- Usage : extraction du texte des PDF importés dans la base documentaire (`lib/docextract.js`), chargée à la demande.
- Mise à jour : changer la version de `pdfjs-dist`, `npm install`, puis `npm run vendor:pdfjs`. Un test vérifie que ces fichiers sont identiques à ceux du paquet.
