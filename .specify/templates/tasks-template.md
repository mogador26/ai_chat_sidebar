# Tâches : [TITRE DE LA FONCTIONNALITÉ]

**Entrées** : `specs/[NNN-nom-court]/` (spec.md, plan.md) | **Tests** : requis (constitution IV)
Format : `- [ ] T001 [P] [US1] Description (chemin/du/fichier)` — `[P]` = parallélisable (fichiers distincts, sans dépendance) ; `[USn]` = user story.
Règle : pour chaque comportement, le test est écrit et vu échouer avant l'implémentation.

## Phase 1 : Initialisation
- [ ] T001 …

## Phase 2 : Fondations (bloque toutes les stories)
- [ ] T002 Test puis …

## Phase 3 : US1 — [titre] (P1) — livrable seule
- [ ] T003 [US1] Test : …
- [ ] T004 [US1] …
**Point de contrôle** : US1 fonctionne et se teste indépendamment.

## Phase 4 : US2 — [titre] (P2)
- [ ] T005 [P] [US2] …

## Phase N : Finition
- [ ] T0xx Documentation (README, INSTALL, specs/README.md)
- [ ] T0xx `npm test` et `npm run lint` verts
- [ ] T0xx Vérifications non automatisables (ex. dans un vrai Firefox) — **non vérifié automatiquement** tant que non fait

## Dépendances
[ex. Phase 2 avant toutes les stories ; T004 après T003.]

## Convergence
<!-- Phase Converge : écarts constatés entre le code livré et spec/plan/tasks, ajoutés ici puis traités. -->
