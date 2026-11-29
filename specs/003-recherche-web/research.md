# Recherche technique — 003

| Sujet | Décision | Alternatives |
|---|---|---|
| Source de résultats par défaut | DuckDuckGo version HTML (`POST html.duckduckgo.com/html/`), liens décodés depuis le paramètre `uddg`, publicités ignorées | API payantes (clé obligatoire) ; scraping de Google (bloque) |
| Moteurs alternatifs | SearXNG (`/search?format=json`, nécessite l'activation du JSON) ; Brave (`X-Subscription-Token`) | Bing/Serper/Tavily (peuvent s'ajouter via le même contrat) |
| Fiabilité DDG | Peut afficher une vérification anti-robot : message dédié, moteur alternatif proposé | Retry automatique (aggrave le blocage) |
| Extraction de page | `DOMParser` : suppression `script/style/nav/header/footer/aside/form…`, priorité `main/article`, sauts de ligne sur les blocs | Readability (dépendance) |
| Plafonds | corps lu ≤ 2 Mo ; texte tronqué à `maxToolResultChars` ; timeouts 20 s / 25 s | — |
| Recherche native OpenAI/Anthropic | Non utilisée (spécifique à chaque fournisseur, hors modèles locaux) | Option future par fournisseur |
| Permissions | `<all_urls>` si lecture de pages, sinon origine du moteur | Demande par domaine à chaque fetch (invite trop fréquente) |
