# Plan d'implémentation : Import PDF / Office et citations cliquables

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/docextract.js` : PDF via pdf.js (chargé au premier PDF, `isEvalSupported: false`), une page = un marqueur `[p. N]` ; DOCX / PPTX / ODT / ODP : lecture du ZIP (`DecompressionStream("deflate-raw")`) et du XML (`DOMParser`), sans bibliothèque. Refus explicites : PDF scanné, PDF protégé, ancien format OLE (.doc/.ppt/.xls) ou document chiffré, ZIP chiffré ; plafond de 60 Mo par entrée (bombes ZIP), 2 000 pages.
- `vendor/pdfjs/` : copie conforme de `pdfjs-dist` 6.5.438 (`pdf.min.mjs`, `pdf.worker.min.mjs`, licence Apache-2.0) ; `npm run vendor:pdfjs` la régénère ; un test compare les sommes SHA-256 à `node_modules`.
- `lib/ragdb.js` : chaque extrait garde `page` (premier marqueur) et `docUrl` ; recherche renvoyant ces champs.
- `lib/tools.js` / `lib/agent.js` : numérotation unique des sources sur tout un tour (`sourceOffset`), sources attachées au message de l'assistant (`sources`) et persistées.
- `sidebar.js` : `[n]` → bouton `.cite` (hors `pre`, `code`, liens et boutons ; numéro sans source = texte) ; liste « Sources » repliable (document, collection, page, extrait, lien http(s)).
- `options.js` : import PDF / DOCX / ODT / PPTX / ODP (progression page par page), message dédié aux formats refusés ; journal d'import conservé quand la page se redessine (défaut existant trouvé par le test Playwright).

## Vérification de la constitution
I OK (tout est local) · II OK (texte extrait = donnée ; aucun HTML) · III OK (aucune permission) · IV OK (fixtures réelles, tests Node, Chromium et vrai Firefox) · V : **écart justifié** ci-dessous · VI OK.

## Décisions
| Sujet | Décision | Alternative écartée |
|---|---|---|
| PDF | pdf.js embarqué (copie conforme) | analyseur maison : flux compressés, polices, encodages — irréaliste ; service distant : contraire au principe I |
| Office | ZIP + XML natifs | bibliothèque (mammoth, JSZip) : dépendance d'exécution inutile |
| Tests Node | build « legacy » de pdf.js | build moderne : non exécutable dans Node |

## Suivi de complexité
Principe V amendé (constitution 1.2.0) : pdf.js est la seule bibliothèque d'exécution, embarquée telle quelle. `web-ext lint` signale 2 avertissements dans pdf.js (import dynamique) : connus, sans conséquence (CSP `script-src 'self'`), acceptés.
