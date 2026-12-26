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
| [014-masquage-donnees-sensibles](014-masquage-donnees-sensibles/spec.md) | Masquage local des données sensibles avant envoi (e-mail, téléphone, IBAN, NIR, carte, clés d'API, IP) | Implémentée |
| [015-historique-recherche-export](015-historique-recherche-export/spec.md) | Recherche plein texte dans l'historique, export Markdown / JSON | Implémentée |
| [016-prompts-et-assistants](016-prompts-et-assistants/spec.md) | Prompts personnels (commandes /) et assistants choisis en un clic | Implémentée |
| [017-longues-conversations](017-longues-conversations/spec.md) | Compteur de tokens, résumé automatique près de la limite de contexte | Implémentée |
| [018-import-tableurs](018-import-tableurs/spec.md) | Import des tableurs .xlsx et .ods | Implémentée |
| [019-sauvegarde-chiffree](019-sauvegarde-chiffree/spec.md) | Sauvegarde et restauration complètes chiffrées | Implémentée |
| [020-bilan-energie](020-bilan-energie/spec.md) | Bilan énergie et CO₂ cumulé | Implémentée |
| [021-accessibilite](021-accessibilite/spec.md) | Accessibilité : audit axe-core bloquant, clavier, lecteurs d'écran | Implémentée (vérification lecteur d'écran manuelle à faire) |
| [022-termes-personnels-et-resultats-outils](022-termes-personnels-et-resultats-outils/spec.md) | Termes personnels à masquer, masquage des résultats d'outils et extraits | Implémentée |
| [023-assistant-confidentiel](023-assistant-confidentiel/spec.md) | Assistant confidentiel : fournisseurs, outils et embeddings locaux uniquement | Implémentée |
| [024-fichiers-joints](024-fichiers-joints/spec.md) | Fichiers joints à une question (📎 ou glisser-déposer) | Implémentée |
| [025-modifier-et-relancer](025-modifier-et-relancer/spec.md) | Modifier une question et relancer, versions consultables | Implémentée |
| [026-import-dossier-et-epub](026-import-dossier-et-epub/spec.md) | Import d'un dossier entier et des livres EPUB | Implémentée |
| [027-source-precise](027-source-precise/spec.md) | Passage cité surligné dans son document, limitation à certains documents | Implémentée |
| [028-oauth-mcp](028-oauth-mcp/spec.md) | Connexion OAuth aux serveurs MCP | Implémentée (essai avec un service réel à faire) |
| [029-budget-energie](029-budget-energie/spec.md) | Budget énergie mensuel, suggestion d'un modèle plus léger | Implémentée |
| [030-duree-de-conservation](030-duree-de-conservation/spec.md) | Durée de conservation des conversations (suppression automatique) | Implémentée |
| [031-chiffrement-au-repos](031-chiffrement-au-repos/spec.md) | Conversations, termes masqués et base documentaire chiffrés au repos | Implémentée |
| [032-export-documents](032-export-documents/spec.md) | Export d'une réponse ou d'une conversation en .odt / .docx | Implémentée (ouverture dans Microsoft Word à vérifier manuellement) |
| [033-pages-capturees-a-jour](033-pages-capturees-a-jour/spec.md) | Pages capturées à jour : date, vérification, mise à jour | Implémentée |
| [034-page-accueil](034-page-accueil/spec.md) | Page d'accueil à l'installation : données transmises et pourquoi | Implémentée |
| [035-politique-organisation](035-politique-organisation/spec.md) | Configuration imposée par l'organisation (stratégies d'entreprise Firefox) | Implémentée |
| [036-documents-uniquement](036-documents-uniquement/spec.md) | Mode « documents uniquement » : refus sans source, phrases non citées signalées | Implémentée |
| [037-journal-des-envois](037-journal-des-envois/spec.md) | Journal local des envois (sans contenu), chiffré, export CSV | Implémentée |
| [038-prompts-a-variables](038-prompts-a-variables/spec.md) | Prompts à variables : formulaire avant insertion | Implémentée |
| [039-tableaux-vers-tableur](039-tableaux-vers-tableur/spec.md) | Export des tableaux d'une réponse en CSV, ODS, XLSX | Implémentée |
| [040-cout-en-euros](040-cout-en-euros/spec.md) | Coût en euros par réponse, bilan et budget mensuel | Implémentée |

Ces specs sont rédigées après coup : elles décrivent le comportement vérifié par les tests. Les points marqués *non vérifié automatiquement* ou `[À CLARIFIER]` restent ouverts.
Pour les prochaines évolutions, suivre la méthode décrite dans [`AGENTS.md`](../AGENTS.md) §4 (indépendante de l'outil) : `.specify/scripts/bash/create-new-feature.sh "Titre"`, puis spec → plan → tasks à partir des modèles de `.specify/templates/`. Les outils intégrant Spec Kit peuvent utiliser leurs commandes `speckit.*`, facultatives.


**Audit de sécurité (2026-11-21)** : 4 failles corrigées avec tests (`tests/security.test.js`, tests « sécurité » de `options.test.js` et `agent.test.js`) — détournement de tokens à l'import de configuration, contournements du filtre d'adresses privées de `web_fetch`, auto-approbation de `web_fetch` (exfiltration), blocage du rendu Markdown. Risques résiduels listés dans le README (section Sécurité).
