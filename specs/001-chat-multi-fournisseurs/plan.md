# Plan d'implémentation : Chat avec fournisseurs IA configurables

**Branche** : `001-chat-multi-fournisseurs` | **Date** : 2026-10-27 | **Spec** : [spec.md](spec.md)

## Résumé
Interface de chat dans la barre latérale Firefox (MV3), pilotée par des adaptateurs LLM (OpenAI-compatible, Anthropic) en streaming SSE, avec configuration des fournisseurs dans une page d'options et persistance dans `storage.local`.

## Contexte technique
**Langage/Version** : JavaScript (modules ES), sans transpilation
**Dépendances d'exécution** : aucune
**Dépendances de dev** : `web-ext`, `jsdom`, `fake-indexeddb`
**Stockage** : `browser.storage.local` (providers, settings, `conv:<id>`, `convIndex`) — repli mémoire si `browser` indisponible (tests)
**Tests** : `node:test` — pages réelles dans jsdom + faux serveurs HTTP
**Plateforme cible** : Firefox ≥ 140 bureau ; Android ≥ 142 en mode onglet (non testé)
**Contraintes** : CSP `script-src 'self'` ; pas de HTML dynamique ; permissions d'hôte optionnelles
**Échelle** : quelques dizaines de conversations, historique de messages de taille modérée

## Vérification de la constitution
| Principe | Statut | Note |
|---|---|---|
| I. Données locales | OK | Requêtes uniquement vers les URLs configurées |
| II. Sécurité | OK | Rendu Markdown sans `innerHTML` ; tokens exclus de l'export |
| III. Permissions | OK | `optional_host_permissions: <all_urls>` demandé par origine, sans port |
| IV. Tests | OK | 80+ tests, serveurs simulés |
| V. Simplicité | OK | Aucun bundler |
| VI. Français | OK | |

## Structure du projet
```
specs/001-chat-multi-fournisseurs/   spec.md plan.md research.md data-model.md quickstart.md contracts/ tasks.md
manifest.json  background.js
lib/{util,sse,storage,llm,dom,markdown,agent,services}.js  lib/common.css
sidebar/{sidebar.html,sidebar.css,sidebar.js}
options/{options.html,options.css,options.js}
tests/{helpers,sse,llm,markdown,sidebar,options}.test.js
```
**Décision de structure** : modules partagés dans `lib/`, deux pages (barre latérale, options) qui importent `lib/` ; `background.js` minimal.

## Décisions clés (détails dans research.md)
- Deux adaptateurs normalisant messages, appels d'outils et flux vers un format interne unique.
- Permissions : un seul motif `schéma://hôte/*` (Firefox ignore le port) ; appel synchrone au clic.
- Rendu Markdown maison, construit nœud par nœud.
- `normalizeHistory` répare les historiques avant chaque envoi.

## Suivi de complexité
Aucun écart à la constitution.
