# Plan d'implémentation : Accessibilité

**Spec** : [spec.md](spec.md)

## Résumé
- `@axe-core/playwright` (dépendance de **test**, épinglée ; jamais dans le paquet) : `e2e/a11y.spec.mjs` audite (WCAG 2.0/2.1 A et AA) le chat — accueil, conversation, panneaux Historique et Outils, liste des commandes /, bandeau des données sensibles — et les six onglets des paramètres ; tout écart fait échouer la CI (Chromium et Firefox).
- Corrections issues de l'audit : contraste de `--muted` (thème clair, ≥ 4,5:1), nom accessible du sélecteur de fichier d'import, classe `.sr` (texte réservé aux lecteurs d'écran) qui n'était pas définie.
- Clavier : panneaux en `role=region` nommée, focus placé dans le panneau à l'ouverture, rendu au bouton d'origine à la fermeture (Échap) ; liste des commandes / en `listbox` pilotée par `aria-activedescendant` (feature 016).
- Lecteurs d'écran : `#messages` n'est plus une zone `aria-live` (le flux était lu jeton par jeton) ; `aria-busy` pendant la génération ; annonce « Réponse en cours… » / « Réponse terminée. » dans une zone `role=status` dédiée ; citations nommées « Source n : … ».
- `prefers-reduced-motion` : animations et transitions coupées (chat et paramètres).
- Vérification manuelle au lecteur d'écran ajoutée à AGENTS.md.

## Constitution
IV renforcé (test bloquant) · V : dépendance de développement uniquement · autres OK.
