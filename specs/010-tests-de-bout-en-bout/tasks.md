# Tâches : Tests de bout en bout avant chaque Release
- [x] T001 `e2e/server.mjs` (fichiers + API simulée, journal des requêtes) et `e2e/shim.js` (API browser.*)
- [x] T002 `playwright.config.mjs` (Chromium + Firefox, serveur web, traces et captures en cas d'échec)
- [x] T003 [US2] Parcours : fournisseurs, chat, e-mail, sécurité (XSS, mot de passe principal), titre, affichage
- [x] T004 [US1] CI GitHub : job `e2e`, prérequis de `release-please` ; GitLab : job `e2e`, prérequis de `release`
- [x] T005 Exclusion du paquet, `.gitignore`, `.dockerignore`, documentation (README, AGENTS.md)
- [ ] T006 Premier passage des tests Firefox dans la CI — **non vérifié localement**

## Convergence
