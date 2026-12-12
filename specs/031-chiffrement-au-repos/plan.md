# Plan d'implémentation : Chiffrement au repos

**Spec** : [spec.md](spec.md)

## Résumé
- Clé : celle du coffre existant (`lib/vault.js`, AES-256-GCM) — clé locale non extractible, ou clé dérivée du mot de passe principal (en session).
- `lib/storage.js`
  - Conversations : contenu enregistré sous forme d'une chaîne chiffrée (JSON) ; titres de l'index chiffrés ; dates en clair (tri, durée de conservation 030). `loadConversation` lève `VaultLockedError` sans la clé, renvoie null si illisible ; `listConversations` renvoie « 🔒 verrouillé » (`locked: true`).
  - Termes à masquer (`redactTerms`) : liste chiffrée en un bloc ; `loadConfig` / `saveSettings` les rendent en clair.
  - `rekey(meta, key, cfg, oldKey)` : secrets, conversations, termes et base documentaire re-chiffrés (base d'abord, en une transaction ; stockage local ensuite, en une écriture). Clé perdue (`resetVault`) : données chiffrées illisibles supprimées.
  - `migrateSecrets` : migration unique (`atRestVersion: 1`) des données en clair des versions antérieures ; relancée après déverrouillage si le coffre était verrouillé.
- `lib/ragdb.js` : champs `name`, `url` (documents) et `text`, `docName`, `docUrl` (extraits) scellés à l'écriture (hors transaction), ouverts à la lecture (liste, recherche, source, export) ; cache mémoire refusé une fois le coffre reverrouillé ; `reencryptAll(oldKey, key)`.
- Interfaces : historique et panneaux de la base « 🔒 verrouillé » ; dernière conversation rouverte au déverrouillage ; textes du coffre et de la réinitialisation mis à jour.

## Constitution
I (protection des données locales) renforcé · II–VI OK.

## Limites connues
- Embeddings, noms de collections, dates, tailles et numéros de page restent en clair.
- Le changement de mot de passe écrit la base documentaire puis le stockage local : une interruption entre les deux (fermeture brutale) peut rendre la base illisible.
