# Spécification fonctionnelle : Import des tableurs (.xlsx, .ods)

**Branche** : `018-import-tableurs` | **Créée** : 2026-12-11 | **Statut** : Implémentée
**Entrée** : « tableurs .xlsx et .ods, même méthode que les fichiers Word (ZIP et XML), sans bibliothèque »

## Scénarios utilisateur et tests
1. **Quand** l'utilisateur importe un classeur `.xlsx` ou `.ods`, **alors** chaque feuille devient une section « Feuille : nom » et chaque ligne une ligne de texte (cellules séparées par « | »), valeurs calculées comprises.
2. Les cellules et lignes vides répétées (fréquentes en ODS) n'engendrent pas de texte ; une feuille très grande est plafonnée et le message d'import le signale.
3. `.xls` (ancien format) et classeurs chiffrés : message explicite.

## Exigences
- **FR-001** : chaînes partagées, texte en ligne, nombres, booléens et formules (dernière valeur calculée) pris en charge.
- **FR-002** : plafond de 50 000 lignes par feuille et 60 Mo par entrée ZIP.

## Critères de réussite
- **SC-001** : une question sur une valeur d'une feuille retrouve la ligne correspondante.
