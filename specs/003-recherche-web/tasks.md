# Tâches : Recherche web par le modèle

**Entrées** : `specs/003-recherche-web/` | Statut : réalisées sauf mention
## Phase 1 : Fondations
- [x] T001 Tests puis `lib/web.js` : analyse DuckDuckGo (décodage `uddg`, publicités), SearXNG, Brave, erreurs lisibles
- [x] T002 Tests puis `htmlToText` et `webFetch` (types refusés, plafond, timeouts)
- [x] T003 Tests puis `isPrivateHost` + contrôle des redirections
- [x] T004 Réglages par défaut `web*` dans `lib/storage.js`
## Phase 2 : US1/US2 — Activer et chercher (P1)
- [x] T005 [US2] Intégrer `web_search`/`web_fetch` au `ToolRegistry` (test d'exposition conditionnelle)
- [x] T006 [US2] Prompt système : date du jour et consigne de citation
- [x] T007 [US1] Bouton 🌐 : demande de permission synchrone, bascule, réactivation des outils (+ test)
## Phase 3 : US3/US4 — Pages et moteurs (P2)
- [x] T008 [US4] Section « Recherche web » des paramètres : moteur, URL, clé, nombre, lecture de pages, test
- [x] T009 [FR-007] Exclure `webSearchToken` de l'export par défaut, le conserver à l'import
## Phase 4 : Finition
- [x] T010 README : configuration, limites, sécurité
- [ ] T011 Vérifier dans Firefox avec les vrais moteurs (DDG peut demander une vérification) — **non vérifié automatiquement**
- [ ] T012 *(évolution possible)* Résolution DNS avant `web_fetch`, moteurs supplémentaires (Tavily, Serper), recherche native des fournisseurs
## Dépendances
T001–T004 avant T005 ; T005 avant T007–T008.
