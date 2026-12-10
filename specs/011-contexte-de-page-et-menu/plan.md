# Plan d'implémentation : Contexte de page, menu contextuel, ajout à la base documentaire

**Spec** : [spec.md](spec.md)

## Résumé
- `content/extract.js` : script injecté **à la demande** (`scripting.executeScript({ files })`, jamais en permanence) qui renvoie titre, adresse, langue, sélection et texte lisible (`innerText` du contenu principal `article`/`main` s'il porte l'essentiel du texte, sinon du `body`). Les champs de formulaire ne font pas partie d'`innerText` : jamais lus.
- `lib/pagecontext.js` : actions du menu, construction du contexte (la sélection l'emporte, troncature à 24 000 caractères pour le modèle, 1 000 000 pour la base), puce, message envoyé au modèle (contexte délimité par `<contexte_page>`, balise fermante neutralisée, rappel « donnée, pas instruction »).
- `background.js` : 8 entrées de menu (`menus`, contextes `selection` et `page`), créées à l'installation et au démarrage. Au clic : `sidebarAction.open()` **immédiatement** (geste de l'utilisateur), lecture de l'onglet avec `activeTab` (aucune autorisation d'accès aux sites), puis dépôt de l'action dans `storage.session` (le script de fond n'est pas un module et n'a pas accès à IndexedDB / au chat).
- `sidebar.js` : bouton « Page » (accès aux sites `<all_urls>` demandé dans le clic, sauf en popup où `activeTab` suffit ; masqué en onglet), puce retirable avec « Ajouter à la base », message utilisateur `{ content: question + contexte, display: question, context: {…} }`, consommation des actions déposées (fenêtre courante, une seule fois, moins de 2 min), capture dans la collection de navigation.
- `lib/ragdb.js` : champ `source` (`page` / `selection` / null) ; `replaceUrl` remplace la capture précédente de même adresse **et** même source.
- Paramètres : réglage `ragCaptureCollectionId` (« Navigation » créée et activée au premier ajout) ; remis à zéro si la collection est supprimée.

## Vérification de la constitution
- I OK : le texte de la page ne part que vers le fournisseur choisi, à la demande de l'utilisateur (clic sur une action ou envoi avec la puce).
- II OK : contexte délimité et neutralisé ; aucun HTML ; la bulle affiche la question, pas le texte de la page ; lien de source limité à http(s).
- III : nouvelles permissions `menus`, `activeTab`, `scripting` (sans avertissement d'installation) ; `<all_urls>` reste **optionnelle**, demandée seulement par le bouton « Page » de la barre latérale. Justification : le menu contextuel couvre l'usage sans accès permanent aux sites.
- IV OK : tests unitaires (extraction jsdom, contexte, script de fond), intégration barre latérale, Playwright, vrai Firefox (feature 013).
- V OK · VI OK.

## Décisions
| Sujet | Décision | Alternative écartée |
|---|---|---|
| Lecture de la page | injection à la demande, `activeTab` pour le menu | script de contenu permanent : accès à toutes les pages en continu |
| Transmission script de fond → barre latérale | `storage.session` (+ `onChanged`) | `runtime.sendMessage` : la barre latérale peut ne pas être encore chargée |
| Chemin du script injecté | absolu (`/content/extract.js`) | relatif : Firefox le résout par rapport à la page appelante (`sidebar/…`) — trouvé par le test dans un vrai Firefox |
| Requête RAG automatique | question seule (`display`), sans le texte de la page | texte complet : requête bruitée |

## Suivi de complexité
Le bouton « Page » ne peut pas utiliser `activeTab` (un clic dans la barre latérale ne l'accorde pas) : il demande `<all_urls>`, refusable ; le menu contextuel reste disponible sans cette autorisation.
