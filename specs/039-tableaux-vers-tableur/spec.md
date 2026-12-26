# Spécification fonctionnelle : Tableaux vers tableur

**Branche** : `039-tableaux-vers-tableur` | **Créée** : 2026-12-26 | **Statut** : Implémentée
**Entrée** : « un tableau d'une réponse s'exporte en .ods, .xlsx ou CSV, en réutilisant le générateur de fichiers sans bibliothèque. »

## Scénarios utilisateur et tests
1. Sous chaque tableau d'une réponse terminée : « Tableau → CSV · ODS · XLSX ».
2. Les nombres (« 1 234,56 », « 12.5 », « 42 % », « -3 ») deviennent des cellules numériques ; le reste reste du texte ; la première ligne est mise en gras.
3. Le fichier porte le nom de la conversation et le numéro du tableau.

## Exigences
- **FR-001** : production locale ; CSV UTF-8 avec BOM et séparateur « ; » ; ODS et XLSX valides (relus par l'extracteur de l'extension, ouverts par LibreOffice).
- **FR-002** : aucune formule n'est créée : une cellule commençant par `=`, `+`, `-` (non numérique) ou `@` est enregistrée comme texte (protection contre l'injection de formules dans le CSV).
