# Spécification fonctionnelle : Budget énergie mensuel et suggestion de modèle plus léger

**Branche** : `029-budget-energie` | **Créée** : 2026-12-12 | **Statut** : Implémentée
**Entrée** : « budget énergie mensuel avec alerte ; suggestion d'un modèle plus léger quand la question est simple ; l'utilisateur garde le choix »

## Scénarios utilisateur et tests
1. Dans Paramètres → Énergie, l'utilisateur fixe un budget mensuel (Wh, 0 = aucun) ; une jauge montre la consommation du mois.
2. **Quand** le cumul du mois franchit 80 % puis 100 % du budget, **alors** une notice l'indique une seule fois par seuil et par mois ; rien n'est bloqué.
3. **Quand** une question est simple (courte, sans fichier, page, outil ni code) et que le modèle utilisé est nettement plus gros qu'un autre modèle disponible chez le même fournisseur, **alors** le détail énergie de la réponse suggère ce modèle (« ≈ 8 fois moins d'énergie ») avec un bouton « Utiliser ce modèle » ; la suggestion est désactivable.

## Exigences
- **FR-001** : calculs locaux à partir des estimations existantes (feature 006/020).
- **FR-002** : jamais de changement de modèle sans clic de l'utilisateur.

## Critères de réussite
- **SC-001** : les alertes apparaissent exactement aux seuils (tests).
