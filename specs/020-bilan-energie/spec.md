# Spécification fonctionnelle : Bilan énergie et CO₂ cumulé

**Branche** : `020-bilan-energie` | **Créée** : 2026-12-11 | **Statut** : Implémentée
**Entrée** : « bilan cumulé par jour, par mois et par modèle, avec des équivalences, calculé localement »

## Scénarios utilisateur et tests
1. Chaque estimation de réponse (feature 006) alimente un journal local agrégé par jour et par modèle (nombre de réponses, Wh, g CO₂e, tokens) — indépendant de l'historique : supprimer une conversation ne fausse pas le bilan.
2. Paramètres → Énergie affiche : aujourd'hui, 7 derniers jours, mois en cours, total ; un tableau par modèle ; un histogramme textuel des 30 derniers jours ; des équivalences (comme pour une réponse).
3. Export CSV et remise à zéro (avec confirmation).

## Exigences
- **FR-001** : stockage local uniquement, 400 jours au plus.
- **FR-002** : valeurs centrales des fourchettes, avec le rappel « ordre de grandeur ».

## Critères de réussite
- **SC-001** : le total affiché égale la somme des estimations enregistrées (test).
