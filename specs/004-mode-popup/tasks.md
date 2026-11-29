# Tâches : Mode popup

- [x] T001 Test `background.test.js` : `setPopup` selon `openMode`, mise à jour sur `storage.onChanged`, bascule de la barre latérale en mode `sidebar`
- [x] T002 `background.js` : `applyOpenMode()` (réveil, `onStartup`, `onInstalled`, changement de réglage)
- [x] T003 [P] Classe `popup` selon `?mode=popup` + CSS 480×580 (+ test sidebar)
- [x] T004 [P] Sélecteur « Affichage » dans Paramètres → Général, avec avertissement
- [x] T005 README : fonctionnement et limite de fermeture
- [ ] T006 Vérifier dans Firefox (taille réelle, fermeture, redémarrage) — **non vérifié automatiquement**
- [ ] T007 *(évolution possible)* Conserver la réponse partielle à la fermeture du popup, ou déléguer le streaming au script de fond
## Dépendances
T001 avant T002 ; T003/T004 indépendantes.
