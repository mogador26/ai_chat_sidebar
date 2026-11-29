# Tâches : Chat avec fournisseurs IA configurables

**Entrées** : `specs/001-chat-multi-fournisseurs/` | **Tests** : requis (constitution IV) | Statut : toutes réalisées
Format : `[ID] [P?] [Story] Description` — `[P]` = parallélisable.

## Phase 1 : Initialisation
- [x] T001 Créer `manifest.json` MV3 (sidebar_action, options_ui, permissions optionnelles, CSP) et `package.json`
- [x] T002 [P] Créer `lib/util.js`, `lib/dom.js`, `lib/common.css`, icône `icons/icon.svg`
- [x] T003 [P] Configurer `web-ext lint` et `node --test`

## Phase 2 : Fondations (bloque toutes les stories)
- [x] T004 Test puis `lib/sse.js` (flux fragmentés, `\r\n`, UTF-8 coupé, annulation)
- [x] T005 `lib/storage.js` : réglages par défaut, providers, conversations, repli mémoire
- [x] T006 Tests puis `lib/llm.js` : adaptateur OpenAI (texte, raisonnement, `/models`, erreurs)
- [x] T007 Tests puis adaptateur Anthropic, `normalizeHistory`, `describeError`
- [x] T008 [P] Tests puis `lib/markdown.js` (rendu sûr)

## Phase 3 : US1 — Configurer un fournisseur (P1)
- [x] T009 [US1] Test `options.test.js` : préréglages, test de connexion, token masqué
- [x] T010 [US1] `options/options.html|css|js` : onglet Fournisseurs, demande de permission synchrone, avertissement HTTP, suppression en deux étapes
- [x] T011 [US1] Correctif : nom du préréglage mis à jour au changement de préréglage

## Phase 4 : US2 — Discuter (P1)
- [x] T012 [US2] Test `sidebar.test.js` : streaming, Markdown, HTML hostile inerte, restauration
- [x] T013 [US2] `sidebar/*` : composition, rendu progressif, Stop/Échap, régénérer, bloc raisonnement, écran d'accueil
- [x] T014 [US2] Correctif : `retryTurn()` relit fournisseur et modèle courants

## Phase 5 : US3 — Modèles (P1)
- [x] T015 [US3] Test : liste déroulante, ↻, choix, saisie libre
- [x] T016 [US3] Remplacer le champ + datalist par un `<select>`, bouton ↻ (permission synchrone), « Autre modèle… »

- [x] T016b [US3] Correctif : changer de fournisseur ne s'appliquait pas en conversation (l'ancien `conv.providerId` ré-écrasait la sélection) ; test de non-régression, liste de modèles du nouveau fournisseur chargée depuis l'API

- [x] T016c [US3] Correctif : le « modèle par défaut » prenait le 1er modèle de la liste (parfois un modèle d'embeddings → HTTP 422 « Model has wrong type »). `modelKind`/`listModelsDetailed`, filtre des modèles de chat, défaut jamais non-chat, suggestions d'embeddings dans l'onglet RAG, message d'erreur dédié + tests

## Phase 6 : US4/US5 — Historique et export (P2/P3)
- [x] T017 [US4] Panneau d'historique (recherche, suppression), dernière conversation restaurée
- [x] T018 [US5] Export sans secrets / import qui conserve les tokens locaux (+ test)

## Phase 7 : Finition
- [x] T019 README en français, `.gitignore`, `npm run build`
- [ ] T020 Valider manuellement dans Firefox (invites de permission, rendu, Android) — **non vérifié automatiquement**

## Dépendances
Phase 2 → toutes les stories ; US1 avant US2 (un fournisseur est requis) ; US3 après US2.
