# Plan d'implémentation : Bilan énergie et CO₂ cumulé

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/energylog.js` (pur, testé) : `addToLog` (agrégation jour × « fournisseur · modèle » : réponses, Wh, g CO₂e, tokens ; valeurs centrales ; purge au-delà de 400 jours), `summarizeLog` (aujourd'hui, 7 jours, mois, total, par modèle trié, 30 derniers jours), `logToCsv` (séparateur « ; », virgule décimale).
- `storage.js` : clé `energyLog`, `recordEnergy` (écritures en file).
- `sidebar.js` : chaque événement `energy` (feature 006) alimente le journal.
- `options.js` : onglet « Énergie » — 4 totaux, équivalences, histogramme 30 jours (barres CSS, `role=img` avec description), tableau par modèle, export CSV, remise à zéro confirmée.

## Constitution
I OK (local uniquement) · II–VI OK.
