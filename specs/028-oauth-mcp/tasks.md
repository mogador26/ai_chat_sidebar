# Tâches : Connexion OAuth aux serveurs MCP
- [x] T001 Tests `tests/oauth.test.js` (découverte, enregistrement, PKCE, jetons, renouvellement, sans enregistrement automatique) puis `lib/oauth.js`
- [x] T002 Test registre (authentification requise, renouvellement avant connexion) puis `tools.js` / `services.js` / `mcp.js`
- [x] T003 Test chiffrement des jetons (`tests/vault.test.js`) puis `storage.js`
- [x] T004 Test paramètres (Se connecter, accès dans le clic, jetons, déconnexion) puis interface, export et import
- [x] T005 Vrai Firefox : permission `identity` acceptée, adresse de retour
- [ ] T006 Essai avec un service OAuth réel — **non fait** (aucun service accessible depuis l'environnement de développement)
