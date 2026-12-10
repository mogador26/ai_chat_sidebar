# Plan d'implémentation : Tests de bout en bout avant chaque Release

**Spec** : [spec.md](spec.md)

## Résumé
Playwright (`@playwright/test` épinglé) charge les pages de l'extension servies par `e2e/server.mjs` (fichiers de l'extension + API compatible OpenAI simulée en SSE). `e2e/shim.js`, injecté avant les scripts, fournit `browser.storage` (local/session partagés entre pages, `onChanged` via l'événement `storage`), `permissions` (accordées, journalisées), `runtime`, `tabs` (journalisés). Projets Chromium et Firefox (`E2E_BROWSERS`).

## Vérification de la constitution
I OK (aucun réseau externe) · II OK (test XSS dédié) · III OK (demandes de permission vérifiées) · IV OK (renforcé) · V OK (dépendance de développement seulement, exclue du paquet) · VI OK

## Décisions
| Sujet | Décision | Alternative écartée |
|---|---|---|
| Charger l'extension | pages servies en HTTP + API simulée | Firefox de Playwright + installation par le protocole de débogage : non supporté officiellement, fragile |
| Navigateurs | Chromium + Firefox en CI | Firefox seul : moins de couverture du moteur |
| Données | API LLM simulée déterministe | API réelle : secrets, coût, instabilité |

## Suivi de complexité
Le Firefox de Playwright n'a pas pu être exécuté dans l'environnement de développement (téléchargement bloqué) : validé en Chromium, Firefox exécuté par la CI.
