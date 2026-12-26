# Spécification fonctionnelle : Coût en euros

**Branche** : `040-cout-en-euros` | **Créée** : 2026-12-26 | **Statut** : Implémentée
**Entrée** : « on saisit le tarif de chaque modèle, l'extension affiche le coût et un budget mensuel avec une alerte, sur le modèle du budget énergie. »

## Scénarios utilisateur et tests
1. Fournisseur (Paramètres) → « Tarifs (€ par million de tokens) » : lignes modèle / entrée / sortie ; « * » s'applique à tous les modèles sans ligne propre.
2. **Quand** un tarif s'applique, **alors** le coût de chaque réponse s'affiche sous la réponse (« 💶 ≈ 0,0021 € », « estimé » si le fournisseur ne renvoie pas les tokens) ; total de la conversation.
3. Paramètres → Énergie : coût du jour, de la semaine, du mois, total et par modèle ; budget mensuel en euros (alertes à 80 % et 100 %, rien n'est bloqué) ; colonne « € » dans l'export CSV.

## Exigences
- **FR-001** : calcul local : tokens d'entrée et de sortie renvoyés par l'API, sinon estimés (≈ 4 caractères par token) ; outils et résumés compris.
- **FR-002** : sans tarif, aucun coût n'est affiché ni compté.
