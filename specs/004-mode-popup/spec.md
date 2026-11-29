# Spécification fonctionnelle : Ouverture en popup ou en barre latérale

**Branche** : `004-mode-popup` | **Créée** : 2026-10-27 | **Statut** : Implémentée (rétro-spécification)
**Entrée** : « exécution sous forme de popup »

## Scénarios utilisateur et tests *(obligatoire)*

### User Story 1 — Choisir le mode d'ouverture (Priorité : P1)
L'utilisateur choisit dans les paramètres si le bouton de la barre d'outils ouvre le chat dans une fenêtre popup ou dans la barre latérale.

**Test indépendant** : régler « Fenêtre popup » → un clic sur le bouton ouvre le popup ; régler « Barre latérale » → la barre latérale s'ouvre/se ferme.

**Scénarios d'acceptation**
1. **Étant donné** le mode « Barre latérale » (défaut), **quand** il clique sur le bouton, **alors** la barre latérale bascule (ouverture ou fermeture).
2. **Étant donné** le mode « Fenêtre popup », **quand** il clique, **alors** le chat s'ouvre dans un popup de taille fixe, avec les mêmes fonctions (modèle, outils, historique, 🌐).
3. **Quand** il change de mode, **alors** le changement est pris en compte immédiatement, sans réinstaller l'extension, et après un redémarrage de Firefox.
4. **Étant donné** n'importe quel mode, **quand** il utilise `Alt+Maj+Y`, **alors** la barre latérale s'ouvre.

### User Story 2 — Continuer dans un onglet (Priorité : P2)
Depuis le popup, « Ouvrir dans un onglet » permet de poursuivre une longue réponse sans qu'elle soit interrompue par un clic ailleurs.

### Cas limites
- Le popup se ferme au clic extérieur : la réponse en cours est interrompue *(limite documentée)*.
- Firefox pour Android sans barre latérale : le chat s'ouvre dans un onglet.
- Stockage illisible au démarrage : repli silencieux sur la barre latérale.

## Exigences *(obligatoire)*
- **FR-001** : Le système MUST proposer le réglage `openMode` (`sidebar` par défaut, `popup`) dans Paramètres → Général → Affichage, avec avertissement sur la fermeture du popup.
- **FR-002** : Le script de fond MUST appliquer le mode au démarrage, à l'installation, à chaque réveil et à chaque changement de réglage.
- **FR-003** : En mode popup, la page MUST adopter une disposition de 480 × 580 px.
- **FR-004** : Le raccourci `Alt+Maj+Y` MUST continuer d'ouvrir la barre latérale.
- **FR-005** : Sans API de barre latérale (Android), le clic MUST ouvrir le chat dans un onglet.
- **FR-006** : *[À CLARIFIER : persister la réponse partielle lorsque le popup se ferme ?]* — non implémenté.

## Critères de réussite
- **SC-001** : Le mode change en un clic dans les paramètres, effet immédiat.
- **SC-002** : Les mêmes fonctions de chat sont disponibles dans les deux modes.
