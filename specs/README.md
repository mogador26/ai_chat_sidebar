# Spécifications (format Spec Kit)

Constitution : [`.specify/memory/constitution.md`](../.specify/memory/constitution.md)

| Feature | Contenu | Statut |
|---|---|---|
| [001-chat-multi-fournisseurs](001-chat-multi-fournisseurs/spec.md) | Chat en streaming, fournisseurs IA (URL + token), liste et choix des modèles, historique | Implémentée |
| [002-outils-mcp-rag](002-outils-mcp-rag/spec.md) | Outils MCP, RAG local et distant, confirmation d'exécution | Implémentée |
| [003-recherche-web](003-recherche-web/spec.md) | Recherche web et lecture de pages par le modèle | Implémentée |
| [004-mode-popup](004-mode-popup/spec.md) | Ouverture en popup ou en barre latérale | Implémentée |
| [005-limite-debit-429](005-limite-debit-429/spec.md) | Attente (180 s réglable) puis relance proposée après un HTTP 429 | Implémentée |
| [006-energie-co2](006-energie-co2/spec.md) | Indicateur énergie et CO₂ sous chaque réponse | Implémentée |
| [007-titre-chiffrement](007-titre-chiffrement/spec.md) | Titre configurable, chiffrement des clés API, affichage en clair | Implémentée |
| [008-envoi-email](008-envoi-email/spec.md) | Envoi d'une réponse par e-mail (messagerie de l'utilisateur) | Implémentée |
| [009-release-please](009-release-please/spec.md) | Versions et Releases automatiques (release-please), plugin versionné d'après le tag | Implémentée |
| [010-tests-de-bout-en-bout](010-tests-de-bout-en-bout/spec.md) | Tests de bout en bout Playwright (Chromium + Firefox) avant chaque Release | Implémentée |
| [011-contexte-de-page-et-menu](011-contexte-de-page-et-menu/spec.md) | Discuter de la page ou de la sélection, menu du clic droit (Expliquer, Résumer, Traduire, Reformuler), ajout à la base documentaire en un clic | Implémentée |
| [012-import-pdf-office-et-citations](012-import-pdf-office-et-citations/spec.md) | Import PDF / Word / OpenDocument / PowerPoint, citations [n] cliquables vers l'extrait et le document | Implémentée |
| [013-fiabilite-tests-firefox-et-mcp](013-fiabilite-tests-firefox-et-mcp/spec.md) | Tests avec l'extension installée dans un vrai Firefox, ressources et prompts MCP | Implémentée (CI à confirmer, Android manuel) |

Ces specs sont rédigées après coup : elles décrivent le comportement vérifié par les tests. Les points marqués *non vérifié automatiquement* ou `[À CLARIFIER]` restent ouverts.
Pour les prochaines évolutions, suivre la méthode décrite dans [`AGENTS.md`](../AGENTS.md) §4 (indépendante de l'outil) : `.specify/scripts/bash/create-new-feature.sh "Titre"`, puis spec → plan → tasks à partir des modèles de `.specify/templates/`. Les outils intégrant Spec Kit peuvent utiliser leurs commandes `speckit.*`, facultatives.


**Audit de sécurité (2026-11-21)** : 4 failles corrigées avec tests (`tests/security.test.js`, tests « sécurité » de `options.test.js` et `agent.test.js`) — détournement de tokens à l'import de configuration, contournements du filtre d'adresses privées de `web_fetch`, auto-approbation de `web_fetch` (exfiltration), blocage du rendu Markdown. Risques résiduels listés dans le README (section Sécurité).
