# Spécification fonctionnelle : Journal local des envois

**Branche** : `037-journal-des-envois` | **Créée** : 2026-12-26 | **Statut** : Implémentée
**Entrée** : « pour chaque envoi : date, fournisseur, taille, nombre de données masquées, outils utilisés — jamais le contenu. Chiffré, exportable en CSV, soumis à la durée de conservation. Preuve pour un registre RGPD ou un audit. »

## Scénarios utilisateur et tests
1. Paramètres → Général → « Journal des envois » : case à cocher (désactivé par défaut ; imposable par l'organisation, feature 035), nombre d'entrées, 20 dernières entrées, « Exporter (CSV) », « Effacer le journal ».
2. **Quand** le journal est actif, **alors** chaque question envoyée ajoute une entrée : date et heure, fournisseur, hôte de l'API, modèle, assistant, fournisseur local ou distant, taille envoyée (tokens estimés), données masquées, outils exécutés, sources documentaires, résultat (réussi, erreur, interrompu), énergie et coût.
3. Aucune entrée ne contient de texte de question, de réponse, de page ou de résultat d'outil.

## Exigences
- **FR-001** : journal chiffré avec la clé du coffre (features 007, 031) ; coffre verrouillé : entrées gardées en mémoire et écrites au déverrouillage.
- **FR-002** : entrées plus anciennes que la durée de conservation (feature 030, ou 400 jours si illimitée) supprimées ; 10 000 entrées au plus.
- **FR-003** : CSV UTF-8 (séparateur « ; », lisible par un tableur français).
