# Plan d'implémentation : Configuration imposée par l'organisation

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/policy.js` (nouveau) : `readPolicy` (`browser.storage.managed`, objet vide hors environnement géré), `normalizePolicy` (règles valides + valeurs refusées), `providerBlock` / `serviceBlock`, `clampSettings`, `applyPolicy` (fournisseurs fournis fusionnés avec la clé de l'utilisateur, marques `managed` / `blocked`, réglages contraints, `cfg.policy`), `describeRules`.
- `lib/storage.js` : `loadConfig()` applique la stratégie ; `loadConfig({ policy: false })` pour les exports, sauvegardes et re-chiffrements ; `saveList` / `saveSettings` retirent les marques et `_policy` (jamais enregistrés).
- `lib/assistants.js` : `effectiveSettings` réapplique la stratégie après l'assistant. `lib/tools.js` : serveurs MCP et services documentaires bloqués écartés. `lib/services.js` : embeddings d'un fournisseur bloqué refusés.
- Barre latérale : fournisseur bloqué « ⛔ » dans la liste, envoi refusé avec le motif ; message « organisation » pour le confidentiel imposé.
- Paramètres : bandeau sur tous les onglets ; badges (fourni / bloqué) ; champs verrouillés (adresse et nom d'un fournisseur fourni, conservation, masquage, recherche web, journal) ; enregistrement d'un fournisseur hors liste refusé.
- Aucune permission nouvelle (`storage` déjà déclarée) ; aucun schéma requis par Firefox.

## Constitution
I (aucun envoi, réglages locaux) · III (pas de permission) · V (bandeau et verrous textuels) — OK.

## Vérification réelle
`firefox/policies.example.json` copié dans `<Firefox>/distribution/policies.json`, puis `FIREFOX_POLICY_CHECK=1 npm run test:firefox` : la stratégie est lue par l'extension (test 12). Les autres tests réels supposent l'absence de stratégie.
