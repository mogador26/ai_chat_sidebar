# Plan d'implémentation : Recherche web par le modèle

**Branche** : `003-recherche-web` | **Date** : 2026-10-27 | **Spec** : [spec.md](spec.md)

## Résumé
Module `lib/web.js` (recherche multi-moteurs, extraction de texte) branché dans le `ToolRegistry` comme deux outils intégrés ; réglages dans Paramètres → Général ; bouton 🌐 dans la barre latérale.

## Contexte technique
**Langage** : JS ES modules | **Dépendances** : aucune (analyse HTML via `DOMParser` natif)
**Stockage** : réglages `web*` dans `settings` | **Tests** : `tests/web.test.js` (fetch injecté), `sidebar.test.js` (bouton)
**Contraintes** : les requêtes partent de la page d'extension (contourne CORS grâce aux permissions d'hôte) ; permissions optionnelles ; confirmation par défaut

## Vérification de la constitution
| Principe | Statut | Note |
|---|---|---|
| I | OK | Seules les requêtes demandées partent, vers moteur choisi / site demandé ; documenté dans le README |
| II | OK | Confirmation, refus des hôtes privés, pas de cookies, données non fiables |
| III | OK | `<all_urls>` optionnel, demandé au clic ; réduit à l'origine du moteur sans `web_fetch` |
| IV | OK | Moteurs simulés par `fetchImpl` ; refus d'URL privées testés |
| V | OK | Pas de bibliothèque de lecture d'articles |

## Structure
```
lib/web.js         webSearch, webFetch, htmlToText, isPrivateHost, webOrigins, WEB_ENGINES
lib/tools.js       outils web_search / web_fetch (kinds web-search / web-fetch)
lib/agent.js       ajout de la date et de la consigne de citation au prompt
sidebar/           bouton 🌐 (aria-pressed)      options/ section « Recherche web »
tests/web.test.js
```

## Décisions clés (voir research.md)
- Outils pilotés par le modèle plutôt que recherche native des fournisseurs : fonctionne avec tout modèle compatible outils.
- Garde SSRF côté client : liste noire d'hôtes privés, contrôle de l'URL finale après redirection.

## Suivi de complexité
Limite connue : `isPrivateHost` ne résout pas le DNS (un nom public pointant vers une IP privée n'est pas détecté) — acceptée, car la confirmation et l'affichage de l'URL restent la protection principale.
