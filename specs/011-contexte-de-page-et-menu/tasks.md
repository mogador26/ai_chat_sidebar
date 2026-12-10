# Tâches : Contexte de page, menu contextuel, ajout à la base documentaire
- [x] T001 Tests `tests/pagecontext.test.js` (extraction : contenu principal, champs de formulaire exclus, sélection ; contexte : priorité, troncature, neutralisation) puis `content/extract.js` et `lib/pagecontext.js`
- [x] T002 Test `tests/background.test.js` (menus, ouverture synchrone, activeTab, secours `selectionText`, cadre ciblé) puis `background.js` et permissions du manifeste
- [x] T003 [US1] Tests barre latérale (bouton « Page » : demande dans le clic, puce, contexte délimité, refus, page illisible) puis implémentation
- [x] T004 [US2] Tests actions du menu (Expliquer envoyé, « Discuter de cette page » sans envoi, page illisible) puis implémentation
- [x] T005 [US3] Tests capture (collection « Navigation » créée et activée, recapture qui remplace, extrait conservé) puis `ragdb` (`source`) et réglage dans les paramètres
- [x] T006 Playwright (`e2e/page.spec.mjs`) : bouton « Page », action déposée par un autre contexte
- [x] T007 Vrai Firefox (`firefox/extension.test.mjs`) : permissions déclarées, `content/extract.js` sur une vraie page, `storage.session` entre contextes
- [ ] T008 Menu contextuel natif et barre latérale réelle — **vérification manuelle** (AGENTS.md, liste de vérification)

## Convergence
Implémentée. Un défaut trouvé par le test Firefox (chemin relatif du script injecté) a été corrigé.
