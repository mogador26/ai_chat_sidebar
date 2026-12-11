# Plan d'implémentation : Prompts personnels et assistants

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/assistants.js` (pur, testé) : `DEFAULT_PROMPTS` (4 exemples), `parseCommand`, `matchPrompts` (préfixe sans accents, liste fermée dès l'espace), `expandPrompt` (`{date}`, `{heure}`, `{saisie}` — ajouté à la fin s'il n'est pas utilisé —, `{page}`, `{sélection}` → contexte joint, variables inconnues conservées), `effectiveSettings` (prompt système, collections, web, serveurs MCP ; **jamais** `confirmTools`), `applyAssistantToConfig` (vue du registre d'outils : serveurs MCP filtrés).
- `services.js` : le registre d'outils lit la configuration via `applyAssistantToConfig` → collections, web et serveurs MCP de l'assistant actif.
- `sidebar.js` :
  - liste `#slash-menu` (`role=listbox`, options `role=option` + `aria-selected`) pilotée depuis la saisie (`aria-controls`, `aria-activedescendant`, `aria-autocomplete=list`) : ↑ ↓ Entrée Tab Échap, clic ; « /commande texte » + Entrée insère sans envoyer ;
  - `attachPage(prefer)` extrait du bouton « Page » pour `{page}` / `{sélection}` (autorisation demandée dans le même geste) ;
  - sélecteur `#assistant` (masqué sans assistant) : fournisseur/modèle de l'assistant, demande d'accès web si l'assistant l'active, rafraîchissement des outils ; la conversation retient `assistantId` et le restaure à l'ouverture ; bouton web informatif quand l'assistant l'impose.
- `options.js` : onglet « Prompts et assistants » (cartes + formulaires ; validation du nom de commande et des doublons) ; `listWithForm` accepte un formulaire asynchrone.

## Constitution
I OK · II OK (prompts insérés, jamais envoyés seuls ; l'assistant ne lève aucune confirmation) · III aucune permission nouvelle (demandes existantes, dans le geste) · IV tests unitaires + intégration · V/VI OK.
