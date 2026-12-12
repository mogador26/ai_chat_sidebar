# Spécification fonctionnelle : Durée de conservation des conversations

**Branche** : `030-duree-de-conservation` | **Créée** : 2026-12-12 | **Statut** : Implémentée
**Entrée** : « suppression automatique des conversations après N jours, réglable, pour limiter les données conservées (RGPD) »

## Scénarios utilisateur et tests
1. Dans Paramètres → Général → « Conservation des conversations », l'utilisateur choisit : illimitée (défaut), 7, 30, 90, 180 ou 365 jours.
2. **Quand** une durée est choisie, **alors** les conversations dont la dernière modification est plus ancienne sont supprimées automatiquement à l'ouverture du chat et des paramètres (versions, résumés et masquages compris) ; la conversation ouverte n'est jamais supprimée pendant son utilisation.
3. Le réglage affiche combien de conversations seront supprimées et propose « Appliquer maintenant ».
4. Une notice discrète indique le nombre de conversations supprimées automatiquement.

## Exigences
- **FR-001** : suppression définitive et locale ; le bilan énergie (agrégé, sans contenu) n'est pas concerné.
- **FR-002** : la durée est exportée avec la configuration et la sauvegarde chiffrée ; une sauvegarde restaurée est elle-même soumise à la durée.

## Critères de réussite
- **SC-001** : aucune conversation plus ancienne que la durée choisie ne subsiste après l'ouverture du chat (test).
