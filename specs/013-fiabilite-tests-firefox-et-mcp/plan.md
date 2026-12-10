# Plan d'implémentation : Fiabilité — tests dans un vrai Firefox, ressources et prompts MCP

**Spec** : [spec.md](spec.md)

## Résumé
- `firefox/webdriver.mjs` : client WebDriver minimal (fetch vers geckodriver), **sans dépendance**. `firefox/extension.test.mjs` : Firefox sans interface, extension installée en module temporaire, UUID interne fixé (`extensions.webextensions.uuids`), demandes d'autorisation acceptées sans fenêtre (`extensions.webextOptionalPermissionPrompts=false`) mais toujours soumises au geste de l'utilisateur (vrais clics WebDriver). Les pages `moz-extension://` exigent `geckodriver --allow-system-access` (ajouté s'il est reconnu) et se naviguent depuis une page de l'extension.
- 7 scénarios : installation (manifeste, script de fond, permissions déclarées) ; ajout d'un fournisseur avec autorisation réelle ; refus hors geste ; chat ; import PDF + DOCX ; bouton « Page » + `content/extract.js` sur une vraie page ; action déposée dans `storage.session`.
- CI : job GitHub `firefox` (Firefox et geckodriver préinstallés sur ubuntu) prérequis de `release-please` ; job GitLab `firefox` (Firefox de conda-forge via `firefox/install-firefox.sh`) prérequis de `release`.
- `lib/mcp.js` : `listResources`, `readResource`, `listPrompts`, `getPrompt` ; pagination commune (curseur répété ignoré, 1 000 éléments au plus) ; appels uniquement si `capabilities.resources` / `capabilities.prompts` ; contenus binaires décrits, jamais transmis ; notifications `*/list_changed` → rafraîchissement.
- `lib/tools.js` : par serveur annonçant des ressources, outils `resources_list` et `resource_read` (20 premières URI dans la description), soumis à la confirmation comme les autres outils ; `prompts()` / `getPrompt()` pour l'interface.
- `sidebar.js` : panneau Outils — compteur outils · ressources · prompts, prompts listés, formulaire d'arguments (obligatoires marqués), texte inséré dans la zone de saisie **sans envoi**.
- Liste de vérification manuelle (barre latérale réelle, menu contextuel natif, invites d'autorisation affichées, Android) dans `AGENTS.md`.

## Vérification de la constitution
I OK · II OK (ressources = données non fiables, confirmation par défaut ; prompts relus par l'utilisateur avant envoi) · III OK · IV OK (serveurs MCP simulés, vrai Firefox) · V OK (aucune dépendance ajoutée : client WebDriver maison) · VI OK.

## Décisions
| Sujet | Décision | Alternative écartée |
|---|---|---|
| Piloter Firefox avec l'extension | WebDriver (geckodriver) + installation temporaire | Firefox de Playwright : n'installe pas d'extension ; selenium-webdriver : dépendance évitable |
| Ressources pour le modèle | 2 outils génériques par serveur | un outil par ressource : explosion du nombre d'outils |
| Prompts | insérés dans la saisie, jamais envoyés seuls | envoi direct : l'utilisateur doit relire |

## Suivi de complexité
Le menu contextuel natif, la vraie barre latérale (`sidebarAction`) et l'affichage des invites d'autorisation ne sont pas pilotables par WebDriver : liste de vérification manuelle. Android non automatisé.
