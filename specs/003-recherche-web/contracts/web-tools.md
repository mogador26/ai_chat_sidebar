# Contrats — outils web

## `web_search`
Entrée : `{query: string (requis), count?: integer 1..10}`
Sortie : `[n] <titre>\n<url>\n<extrait>` séparés par une ligne vide ; « Aucun résultat web pour « q ». » ; erreur `isError` avec message.

## `web_fetch`
Entrée : `{url: string (requis, http/https)}`
Sortie : `<titre>\n<url finale>\n\n<texte>` (texte tronqué). Refus : hôte privé/local, redirection privée, type `image|audio|video|pdf|zip|octet-stream|office`, statut non 2xx, délai dépassé.

## Moteurs
| Moteur | Requête | Analyse |
|---|---|---|
| duckduckgo | `POST https://html.duckduckgo.com/html/` formulaire `q=` | `.result` hors `.result--ad` ; `a.result__a` (href décodé `uddg`) ; `.result__snippet` |
| searxng | `GET <url>/search?q=…&format=json` (+ `Authorization: Bearer` si token) | `results[].{title,url,content}` ; 403 → aide sur `search.formats` |
| brave | `GET https://api.search.brave.com/res/v1/web/search?q=…&count=n` `X-Subscription-Token` | `web.results[].{title,url,description}` (balises retirées) |
Toutes les requêtes : `credentials: "omit"`.

## Hôtes refusés par `web_fetch`
`localhost`, `*.localhost`, `127.*`, `10.*`, `192.168.*`, `172.16–31.*`, `169.254.*`, `0.*`, `::1`, `fc00::/7`, `fe80::`, `*.local`, `*.internal`, noms sans point.
