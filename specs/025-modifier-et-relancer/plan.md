# Plan d'implémentation : Modifier une question et relancer

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/branches.js` (pur, testé) : `conv.branches[i] = { versions: [suite | null], current }` — la version courante est celle de `conv.messages` (case `null`), chaque version mise de côté = `{ messages, branches }` et emporte les versions situées plus loin (imbrication) ; `editAt`, `switchVersion`, `versionInfo`, `rebuildContent` ; un résumé (017) postérieur au point modifié est abandonné. Structure JSON simple : enregistrée, exportée (JSON, sauvegarde 019).
- `sidebar.js` : à l'envoi, le contexte joint est gardé à part (`msg.suffix` : page, fichiers, avant masquage) ; sous chaque question, boutons « Modifier et relancer » et « ‹ k/n › » (noms accessibles, focus conservé) ; édition dans la bulle (Entrée envoie, Échap annule) ; `guardAndRedact` (assistant confidentiel + données sensibles) mutualisé entre l'envoi et la modification.

## Constitution
I/II OK (mêmes contrôles qu'un envoi) · III aucune permission · IV tests unitaires (versions imbriquées) + intégration · V/VI OK.
