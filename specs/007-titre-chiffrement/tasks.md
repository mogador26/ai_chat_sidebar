# Tâches : Titre configurable et chiffrement des clés API
- [x] T001 Tests puis `lib/vault.js` (AES-GCM, clé locale non extractible, PBKDF2, session, masquage)
- [x] T002 `lib/storage.js` : chiffrement/déchiffrement transparents, migration, verrouillage sans perte, ré-chiffrement atomique
- [x] T003 Paramètres : section « Protection des clés API », bandeau de verrouillage, clés masquées avec Afficher/Copier, champ secret pour la clé de recherche
- [x] T004 Barre latérale : titre (popup/onglet), bandeau de déverrouillage, envoi bloqué si verrouillé ; background : setTitle
- [x] T005 Tests (vault, options, sidebar), README, INSTALL
- [ ] T006 Vérifier dans Firefox (stockage d'une CryptoKey dans IndexedDB, storage.session) — **non vérifié automatiquement**
