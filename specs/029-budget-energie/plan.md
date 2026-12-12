# Plan d'implémentation : Budget énergie mensuel et modèle plus léger

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/energylog.js` (pur, testé) : `monthWh`, `newBudgetAlerts` (seuils 80 % / 100 %, mémorisés par mois dans `log.alerts`, seul le mois courant gardé), `lighterModel` (question simple : ≤ 300 caractères, sans code, page, fichier ni outil ; modèle du même fournisseur au moins 4 fois plus petit en paramètres actifs et d'au moins 3 milliards, d'après `modelSize` de la feature 006 ; modèles d'embeddings et assimilés écartés) ; `addToLog` conserve les autres champs du journal.
- `storage.recordEnergy(report, now, budgetWh)` → `{ alerts, monthWh }`.
- `sidebar.js` : notices de budget ; sous le détail énergie, « 🌱 … ≈ N fois moins d'énergie » + « Utiliser ce modèle » (changement au clic uniquement).
- `options.js` (Énergie) : budget (Wh/mois), jauge `role=meter`, case « Suggérer un modèle plus léger ».

## Constitution
I–VI OK (calculs locaux ; aucune action sans clic).
