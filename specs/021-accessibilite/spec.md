# Spécification fonctionnelle : Accessibilité

**Branche** : `021-accessibilite` | **Créée** : 2026-12-11 | **Statut** : Implémentée
**Entrée** : « audit automatique avec axe-core dans les tests Playwright, navigation clavier complète, vérification au lecteur d'écran »

## Scénarios utilisateur et tests
1. Les pages du chat (état initial, conversation, panneaux Historique et Outils, liste des commandes /) et les onglets des paramètres passent l'audit axe-core (WCAG 2.1 A et AA) **sans violation** : test bloquant en CI.
2. Tout se fait au clavier : panneaux ouverts avec focus sur leur premier élément, Échap pour fermer et retour du focus au bouton d'origine ; liste des commandes / en combobox ARIA.
3. Les réponses en cours sont annoncées sobrement (zone `role=status`), pas jeton par jeton ; les citations et boutons ont des noms accessibles.
4. Les animations respectent `prefers-reduced-motion`.

## Exigences
- **FR-001** : axe-core en dépendance de **test** uniquement (jamais dans le paquet).
- **FR-002** : liste de vérification lecteur d'écran (NVDA ou Orca) ajoutée à la vérification manuelle d'AGENTS.md.

## Critères de réussite
- **SC-001** : 0 violation axe-core sur les vues listées.
