# Plan d'implémentation : Page d'accueil — données transmises

**Spec** : [spec.md](spec.md)

## Résumé
- `welcome/welcome.html` (contenu statique : tableau catégorie / contenu / destinataire / moment), `welcome.css`, `welcome.js` (titre configuré, 2 boutons ; `sidebarAction.open()` appelé de façon synchrone dans le clic, repli en onglet).
- `background.js` : `runtime.onInstalled` (`reason === "install"`) ouvre `welcome/welcome.html` au lieu des paramètres.
- `options.js` : lien « Données transmises et confidentialité » (Général).
- `PRIVACY.md` : politique de confidentialité pour addons.mozilla.org, même contenu.
- Tests : `tests/welcome.test.js` (install / mise à jour, concordance avec le manifeste, boutons), audit e2e, test Firefox réel (onglet ouvert à l'installation).

## Constitution
I (transparence : mention explicite des envois) · V (aucune dépendance) · VI (français, accessible) — OK. Aucune permission nouvelle.
