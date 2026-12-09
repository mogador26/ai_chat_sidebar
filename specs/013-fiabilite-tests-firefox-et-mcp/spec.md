# Spécification fonctionnelle : Fiabilité — tests dans le vrai Firefox, MCP ressources et prompts

**Branche** : `013-fiabilite-tests-firefox-et-mcp` | **Créée** : 2026-12-08 | **Statut** : Implémentée
**Entrée** : « tests dans la vraie extension Firefox (invites de permission, barre latérale, Android) ; MCP plus complet : ressources et prompts »

## Scénarios utilisateur et tests

### User Story 1 — Vérifier l'extension installée dans Firefox (Priorité : P1)
**Scénarios d'acceptation**
1. **Étant donné** une modification, **quand** la CI s'exécute, **alors** l'extension est installée dans un vrai Firefox et ses pages y sont exercées avec les vraies API du navigateur (stockage, chiffrement des clés, demandes d'autorisation, lecture d'une page, menus).
2. **Quand** un de ces tests échoue, **alors** aucune Release n'est créée.
3. Ce qui ne peut pas être automatisé de façon fiable (affichage de la barre latérale, invites d'autorisation à l'écran, Android) fait l'objet d'une liste de vérification manuelle avant chaque Release.

### User Story 2 — Ressources MCP (Priorité : P2)
**Scénarios d'acceptation**
1. **Étant donné** un serveur MCP qui publie des ressources, **alors** le modèle dispose d'un outil pour les lister et d'un outil pour en lire une (soumis à confirmation comme les autres).
2. Les ressources texte sont renvoyées au modèle ; les ressources binaires sont décrites (type, taille) sans être transmises.

### User Story 3 — Prompts MCP (Priorité : P2)
**Scénarios d'acceptation**
1. **Étant donné** un serveur MCP qui publie des prompts, **quand** l'utilisateur ouvre le panneau Outils, **alors** les prompts sont listés avec leur description.
2. **Quand** il en choisit un, **alors** ses arguments sont demandés dans un petit formulaire, puis le texte obtenu est placé dans la zone de saisie (modifiable avant envoi).

## Exigences
- **FR-001** : la CI MUST exécuter des tests dans Firefox avec l'extension réellement installée, prérequis de la Release.
- **FR-002** : une liste de vérification manuelle (barre latérale, invites, Android) MUST être documentée.
- **FR-003** : le client MCP MUST prendre en charge `resources/list`, `resources/read`, `prompts/list`, `prompts/get` (avec pagination), uniquement si le serveur les annonce.

## Critères de réussite
- **SC-001** : les tests Firefox s'exécutent à chaque push sur la branche principale.
- **SC-002** : un serveur MCP de test exposant 2 ressources et 1 prompt est entièrement utilisable.
