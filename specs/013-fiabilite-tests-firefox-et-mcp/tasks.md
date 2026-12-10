# Tâches : Fiabilité — tests dans un vrai Firefox, ressources et prompts MCP
- [x] T001 [US1] `firefox/webdriver.mjs`, `firefox/extension.test.mjs` (7 scénarios), `npm run test:firefox` — **exécutés localement dans Firefox 162**
- [x] T002 [US1] CI GitHub (`firefox`, prérequis de `release-please`) et GitLab (`firefox`, prérequis de `release`), `firefox/install-firefox.sh`, exclusion du paquet
- [x] T003 [US2] Tests `tests/mcp.test.js` (pagination, capacités, binaires, erreurs) puis client MCP
- [x] T004 [US2] Test registre (outils `resources_list` / `resource_read`, confirmation) puis `lib/tools.js`
- [x] T005 [US3] Test barre latérale (prompt → formulaire → zone de saisie, ressource lue par le modèle) puis panneau Outils
- [x] T006 Liste de vérification manuelle (AGENTS.md) et documentation
- [ ] T007 Premier passage des jobs `firefox` dans les CI GitHub et GitLab — **non vérifié** (exécution locale uniquement)
- [ ] T008 Android — vérification manuelle

## Convergence
Implémentée. Les tests dans un vrai Firefox ont trouvé un défaut (chemin relatif du script injecté, feature 011), corrigé.
