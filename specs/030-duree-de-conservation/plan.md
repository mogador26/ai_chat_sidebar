# Plan d'implémentation : Durée de conservation des conversations

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/storage.js` : réglage `retentionDays` (0 = illimitée) ; `countExpiredConversations(days)`, `purgeOldConversations(days, { keepId })` (index et contenus supprimés ; « dernière conversation » effacée si elle est purgée).
- `sidebar.js` : purge à l'ouverture, avant le chargement de la dernière conversation (aucune conversation n'est encore ouverte), notice après l'affichage.
- `options.js` : Général → « Conservation des conversations » (illimitée, 7, 30, 90, 180 jours, 1 an), aperçu du nombre concerné (`role=status`), « Appliquer maintenant ».

## Constitution
I renforcé (minimisation) · II–VI OK.
