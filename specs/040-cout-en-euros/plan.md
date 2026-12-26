# Plan d'implémentation : Coût en euros

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/cost.js` (nouveau) : `parsePrice`, `cleanPrices`, `priceFor` (ligne exacte, sinon « * »), `costOf` (tokens de l'API, sinon estimés : sortie d'après le texte, entrée d'après prompt système + historique + outils), `formatEur`.
- `lib/agent.js` : taille de chaque requête mémorisée ; coût calculé en fin de tour, ajouté au bilan énergie (`report.eur`) ou émis seul (`cost`) si l'indicateur énergie est masqué ; `message.cost`.
- `lib/energylog.js` : champ `eur` (entrées antérieures compatibles), `monthEur`, `newCostAlerts` (80 % / 100 %, une fois par mois), colonne « € » du CSV ; `store.recordEnergy(report, now, budgetWh, budgetEur)`.
- Barre latérale : « 💶 ≈ … € » sous la réponse (total de la conversation), alertes du budget. Paramètres : éditeur de tarifs par fournisseur (fourni par la stratégie possible), coût dans le bilan, budget mensuel en euros.
