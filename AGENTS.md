# AGENTS.md

Instructions pour tout agent de développement (assistant IA de code, quel qu'il soit) et pour les humains qui travaillent sur ce dépôt. Ce fichier ne dépend d'aucun outil particulier : il décrit le projet, les commandes, les règles et la méthode **Spec-Driven Development** ([GitHub Spec Kit](https://github.com/github/spec-kit)) à suivre.

> Si votre agent ne lit pas `AGENTS.md` automatiquement, indiquez-lui de lire ce fichier avant toute tâche (ou créez le fichier d'instructions propre à votre outil avec pour seul contenu un renvoi vers `AGENTS.md`). Ne dupliquez pas les règles ailleurs.

---

## 1. Le projet

**AI Chat Sidebar** : extension Firefox (Manifest V3) de chat avec des LLM (API compatibles OpenAI et Anthropic), outils MCP (outils, ressources, prompts, connexion OAuth), RAG local (PDF, Office, tableurs, EPUB, dossiers, ChromaDB, pages capturées, citations cliquables avec passage dans son document), recherche web, contexte de page et menu du clic droit, masquage des données sensibles et de termes personnels, assistant confidentiel (local uniquement), fichiers joints, modification d'une question avec versions, prompts personnels et assistants, résumé des longues conversations, sauvegarde chiffrée, indicateur, bilan et budget énergie / CO₂, envoi par e-mail via la messagerie de l'utilisateur, clés API chiffrées.

- **Langue** : interface, messages d'erreur, documentation et specs **en français**.
- **Pas d'étape de build** : modules ES natifs, aucune dépendance d'exécution ; le dossier est chargeable tel quel dans Firefox.
- **Cibles** : Firefox ≥ 140 (bureau), Firefox Android ≥ 142 (mode onglet, vérification manuelle uniquement).
- **Accessibilité** : WCAG 2.1 AA (constitution, principe VI) ; audit axe-core bloquant en CI.

### Arborescence

```
manifest.json, background.js     extension (MV3, event page)
lib/                             modules partagés (llm, mcp, rag, ragdb, chroma, tools, agent, web, energy, mail, vault, storage, markdown, dom, util…)
sidebar/                         interface de chat (barre latérale, popup, onglet)
options/                         page de paramètres
welcome/                         page d'accueil ouverte à l'installation (données transmises) ; PRIVACY.md : même texte pour AMO
content/extract.js               script injecté à la demande (texte d'une page)
lib/redact.js · history.js · assistants.js · context.js · energylog.js · backup.js · backupdata.js
                                 masquage, historique, prompts/assistants, longues conversations, bilan énergie, sauvegarde
lib/fileread.js · branches.js · sourceview.js · oauth.js
                                 lecture de fichiers (import, dossier, pièces jointes), versions, source précise, OAuth MCP
lib/docwriter.js · pagerefresh.js
                                 export .odt / .docx sans bibliothèque (ZIP + XML), pages capturées à jour
lib/policy.js · grounding.js · sendlog.js · sheetwriter.js · cost.js
                                 stratégie d'organisation (storage.managed), documents uniquement, journal des envois,
                                 tableaux vers tableur (CSV / ODS / XLSX), coût en euros
vendor/pdfjs/                    pdf.js, copie conforme épinglée (ne pas modifier : npm run vendor:pdfjs)
tests/                           tests node:test (+ fixtures/)
e2e/                             tests de bout en bout Playwright (*.spec.mjs, serveur simulé, shim d'API)
firefox/                         extension installée dans un vrai Firefox (WebDriver/geckodriver, sans dépendance)
.specify/memory/constitution.md  principes non négociables du projet
.specify/templates/              modèles spec / plan / tasks / checklist
.specify/scripts/bash/           script de création d'une feature
specs/NNN-nom/                   une feature = un dossier (spec.md, plan.md, tasks.md…)
README.md, INSTALL.md            documentation utilisateur
.github/workflows/ci.yml         CI + release-please ; .gitlab-ci.yml : variante GitLab
```

---

## 2. Commandes

| Action | Commande |
|---|---|
| Installer les dépendances (outillage de test uniquement) | `npm ci --ignore-scripts` |
| Tests (doivent tous passer) | `npm test` |
| Tests de bout en bout dans de vrais navigateurs (Playwright) | `npm run test:e2e` — navigateurs : `npx playwright install chromium firefox` ; un seul : `E2E_BROWSERS=chromium npm run test:e2e` |
| Accessibilité (axe-core, WCAG 2.1 AA, bloquant) | inclus dans `npm run test:e2e` (`e2e/a11y.spec.mjs`) ; toute nouvelle vue s'ajoute à ce fichier |
| Extension installée dans un vrai Firefox | `npm run test:firefox` — variables `FIREFOX_BIN` et `GECKODRIVER` (ou dans le PATH) ; sans Firefox : `sh firefox/install-firefox.sh` (conda-forge) affiche les variables à exporter |
| Analyse de l'extension (0 erreur ; 2 avertissements connus dans `vendor/pdfjs`) | `npm run lint` |
| Paquet `dist/ai_chat_sidebar-X.Y.Z.zip` (copie en `.xpi` pour Firefox) | `npm run build` |
| Lancer un Firefox de test avec l'extension | `npm start` |
| Tests + lint + paquets dans Docker | `docker build --output type=local,dest=dist .` |

Aucune tâche n'est terminée tant que `npm test`, `npm run test:e2e`, `npm run test:firefox` **et** `npm run lint` ne passent pas. La CI n'ouvre aucune Release PR ni Release si l'un d'eux échoue.

---

## 3. Règles de code

Les règles complètes et prioritaires sont dans [`.specify/memory/constitution.md`](.specify/memory/constitution.md). Résumé opérationnel :

1. **Jamais de HTML dynamique** : pas de `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`. Construire le DOM avec `el()` / `textContent` (`lib/dom.js`). Liens limités à `http(s)` et `mailto`.
2. **Données non fiables** : réponses du modèle, résultats d'outils, pages web, documents importés. Aucun outil piloté par le modèle ne s'exécute sans confirmation par défaut ; les outils pouvant exfiltrer des données (ex. `web_fetch`) n'ont jamais d'autorisation permanente.
3. **Secrets** : toute clé passe par `lib/storage.js`, qui la chiffre (`lib/vault.js`). Ne jamais journaliser, exporter par défaut ni afficher en clair sans action explicite de l'utilisateur.
4. **Permissions** : aucune permission d'hôte à l'installation ; `permissions.request` appelé **de façon synchrone** dans le gestionnaire de clic, avant tout `await`.
5. **Pas de serveur propre ni de télémétrie** : seules les URLs configurées ou approuvées par l'utilisateur sont contactées.
6. **Erreurs actionnables** en français (quoi vérifier), jamais une exception brute.
7. **Simplicité** : pas de bundler, pas de nouvelle dépendance d'exécution sans justification dans `plan.md` (section « Suivi de complexité »).
8. **Tests** : unitaires et d'intégration avec `node:test` (pages réelles dans `jsdom`, faux serveurs HTTP de `tests/helpers.js`, `fake-indexeddb`) ; **de bout en bout** avec Playwright dans `e2e/` (pages de l'extension dans Chromium et Firefox, API d'extension simulée `e2e/shim.js`, API LLM simulée `e2e/server.mjs`). Un parcours utilisateur nouveau ou modifié reçoit un test e2e ; tout bug corrigé reçoit un test de non-régression.

---

## 4. Méthode : Spec-Driven Development

Toute évolution fonctionnelle suit les phases de Spec Kit. La spécification est la source de vérité ; le code en découle. Chaque phase produit un fichier versionné, relu avant de passer à la suivante.

| # | Phase | Produit | Contenu attendu |
|---|---|---|---|
| 0 | **Constitution** | `.specify/memory/constitution.md` | principes non négociables ; modifiée rarement, avec incrément de version |
| 1 | **Specify** | `specs/NNN-nom/spec.md` | **quoi et pourquoi**, sans technologie : user stories priorisées (P1, P2…) testables indépendamment, scénarios *Étant donné / Quand / Alors*, cas limites, exigences `FR-xxx` (MUST/SHOULD), entités, critères de réussite `SC-xxx` mesurables |
| 2 | **Clarify** | `spec.md` (section « Clarifications ») | lever les ambiguïtés marquées `[À CLARIFIER : question]` (5 questions au plus), réponses consignées dans la spec |
| 3 | **Plan** | `plan.md` (+ `research.md`, `data-model.md`, `contracts/`, `quickstart.md` si utiles) | **comment** : contexte technique, vérification de la constitution principe par principe, structure des fichiers, décisions et alternatives écartées, suivi de complexité |
| 4 | **Checklist** *(facultatif)* | `checklists/*.md` | « tests unitaires » de la qualité des exigences ; cochés par un relecteur, jamais par l'agent qui implémente |
| 5 | **Tasks** | `tasks.md` | tâches `- [ ] T001 [P] [US1] Description (fichier)` : Setup → Fondations → une phase par user story (ordre de priorité) → Finition ; `[P]` = parallélisable ; **test avant implémentation** ; dépendances explicites |
| 6 | **Analyze** | rapport (aucune modification) | cohérence spec ↔ plan ↔ tasks ↔ constitution ; corriger à la source puis relancer jusqu'à zéro écart |
| 7 | **Implement** | code + tests | exécuter `tasks.md` dans l'ordre, cocher chaque tâche une fois ses tests verts |
| 8 | **Converge** | section « Convergence » de `tasks.md` | comparer le code livré à spec/plan/tasks ; ajouter les tâches manquantes, ré-implémenter, jusqu'à convergence |

### Mode opératoire (identique quel que soit l'agent)

1. **Créer la feature** :
   ```bash
   .specify/scripts/bash/create-new-feature.sh "Titre court de la fonctionnalité"
   ```
   → crée `specs/NNN-titre-court/` à partir de `.specify/templates/` (et la branche `NNN-titre-court` si le dépôt est un dépôt git propre). Numérotation : 3 chiffres, à la suite du dernier dossier de `specs/`.
2. Rédiger `spec.md` (phase 1) **sans** nom de bibliothèque, d'API ou de fichier. Marquer chaque incertitude `[À CLARIFIER : …]` plutôt que deviner.
3. Clarifier (phase 2) avec le demandeur ; aucune spec ne passe au plan avec un `[À CLARIFIER]` ouvert, sauf choix explicite consigné.
4. Écrire `plan.md` (phase 3) ; tout écart à la constitution va dans « Suivi de complexité » avec sa justification.
5. Écrire `tasks.md` (phase 5), puis faire l'analyse de cohérence (phase 6).
6. Implémenter (phase 7) : pour chaque tâche, test qui échoue → code → test vert → `npm test` + `npm run lint`.
7. Converger (phase 8), puis mettre à jour `README.md` / `INSTALL.md` si le comportement visible change, et l'index [`specs/README.md`](specs/README.md).

Les outils qui intègrent Spec Kit exposent ces phases sous forme de commandes (`speckit.specify`, `speckit.plan`…, dont la syntaxe d'appel varie selon l'outil). Elles sont **facultatives** : le mode opératoire ci-dessus, les modèles de `.specify/templates/` et ce fichier suffisent.

### Tailles de changement

| Changement | Démarche minimale |
|---|---|
| Nouvelle fonctionnalité ou comportement visible modifié | phases 1 → 8, nouveau dossier `specs/NNN-…` |
| Évolution d'une fonctionnalité existante | mettre à jour sa `spec.md` (nouvelle user story / exigence), puis `plan.md` et `tasks.md` du même dossier |
| Correction de bug | test de non-régression + correctif ; tâche ajoutée (cochée) dans le `tasks.md` de la feature concernée |
| Documentation, outillage, refactorisation sans effet visible | pas de spec ; tests et lint verts |

---

## 5. Commits, versions et livraison

- **Messages de commit** au format [Conventional Commits](https://www.conventionalcommits.org/fr/) — ils pilotent `release-please` :
  `feat: …` (version mineure), `fix: …` (corrective), `feat!: …` ou pied `BREAKING CHANGE:` (majeure), `docs:`, `test:`, `chore:`, `refactor:`, `ci:` (pas de version). Portée facultative : `feat(rag): …`.
- **Ne jamais modifier la version à la main** (`manifest.json`, `package.json`, `package-lock.json`, `.release-please-manifest.json`) : la Release PR de release-please met à jour les quatre ensemble (`manifest.json` via `extra-files` de `release-please-config.json`), la CI refuse des versions différentes, et le job `publish` versionne le plugin d'après le tag `vX.Y.Z`.
- Ne pas committer `node_modules/`, `dist/`, `web-ext-artifacts/`, ni aucun secret (clés AMO, tokens).
- Le paquet de l'extension ne doit contenir aucun fichier de développement (tests, specs, `.specify`, CI, `package*.json`, ce fichier) : la CI le vérifie.

### Avant de proposer une modification

- [ ] Spec, plan et tasks à jour pour tout changement visible (section 4)
- [ ] Tests ajoutés ou adaptés ; `npm test`, `npm run test:e2e` et `npm run test:firefox` verts
- [ ] `npm run lint` : 0 erreur, pas d'avertissement nouveau (hors `vendor/`)
- [ ] Changement touchant la barre latérale, le menu, les autorisations ou Android : liste de vérification manuelle ci-dessous
- [ ] Aucun HTML dynamique ni secret journalisé (recherche de `innerHTML`, `eval`, `console.`)
- [ ] Textes d'interface en français ; README / INSTALL mis à jour si besoin
- [ ] Message de commit conventionnel

---

### Vérification manuelle (ce que WebDriver ne pilote pas)

Firefox de bureau, extension chargée par `about:debugging` → « Charger un module temporaire » (ou `npm start`) :
- [ ] Barre latérale : le bouton de la barre d'outils l'ouvre et la ferme ; Alt+Maj+Y aussi ; le titre configuré s'affiche.
- [ ] Mode popup (Paramètres → Général → Affichage) : le bouton ouvre le popup ; « Page » y lit l'onglet **sans** demande d'autorisation.
- [ ] Bouton « Page » dans la barre latérale : l'invite d'accès aux sites s'affiche ; « Refuser » → message ; « Autoriser » → puce 📄 avec le titre de l'onglet.
- [ ] Clic droit sur une sélection : les 5 entrées sont présentes (regroupées sous le nom de l'extension) ; « Expliquer » ouvre la barre latérale et envoie la question.
- [ ] Clic droit sur une page : « Discuter de cette page » (puce, pas d'envoi), « Résumer cette page », « Ajouter cette page à la base documentaire » (message « Ajouté à « Navigation » »).
- [ ] Clic droit sur `about:addons` ou un PDF ouvert dans Firefox : message « Impossible de lire cette page ».
- [ ] Ajout d'un fournisseur : l'invite d'accès à l'origine de l'API s'affiche.
- [ ] Citations : une réponse issue de la base documentaire affiche `[1]` cliquables et la liste « Sources ».

Fonctions v1.7 :
- [ ] Glisser un PDF depuis le gestionnaire de fichiers sur la barre latérale : repère « Déposez… », puce 📎.
- [ ] Paramètres → RAG → « Importer un dossier » : le sélecteur de dossier de Firefox s'ouvre ; récapitulatif importés / ignorés.
- [ ] Serveur MCP protégé par OAuth réel (ex. un serveur de démonstration du fournisseur) : « Se connecter » ouvre la fenêtre du service, retour automatique, outils listés ; « Se déconnecter » efface les jetons.
- [ ] Assistant confidentiel avec Ollama local : badge « 🔒 Local » ; avec un fournisseur distant : envoi bloqué.

Fonctions v1.10 :
- [ ] Stratégie : copier `firefox/policies.example.json` dans `<dossier de Firefox>/distribution/policies.json`, redémarrer : about:policies la liste ; Paramètres affichent le bandeau 🏢, Albert fourni, conservation limitée à 90 jours ; un fournisseur hors liste est « ⛔ » et l'envoi est refusé.
- [ ] Documents uniquement : question hors sujet → refus sans appel au modèle ; question couverte → réponse citée, phrases non citées signalées.
- [ ] Tableau d'une réponse → XLSX : ouvert par Excel (et LibreOffice) sans réparation, nombres alignés à droite ; CSV ouvert par Excel en français (colonnes séparées, accents corrects).
- [ ] Tarifs saisis : coût affiché sous la réponse, cohérent avec la facture du fournisseur à l'ordre de grandeur près.
- [ ] Journal des envois : export CSV lisible ; aucun texte de question dedans.

Fonctions v1.9 :
- [ ] Installation du xpi (première fois) : l'onglet « Bienvenue » s'ouvre après la fenêtre de Firefox ; « Ouvrir le chat » ouvre la barre latérale ; une mise à jour ne le rouvre pas.

Fonctions v1.8 :
- [ ] « Exporter » → Word (.docx) sous une réponse : le fichier s'ouvre dans Microsoft Word sans message de réparation (titres, listes, tableau, lien) ; idem .odt dans LibreOffice.
- [ ] Mot de passe principal défini, Firefox redémarré : l'historique affiche « 🔒 verrouillé » ; après déverrouillage, la dernière conversation réapparaît.
- [ ] Paramètres → RAG → documents : « Vérifier les pages capturées » affiche l'invite d'accès aux sites ; une page modifiée est signalée puis mise à jour.
- [ ] Durée de conservation à 7 jours : une conversation plus ancienne disparaît à la réouverture de la barre latérale (message affiché).

Accessibilité (lecteur d'écran NVDA sous Windows ou Orca sous Linux) :
- [ ] Tab parcourt l'en-tête, la conversation et la saisie dans l'ordre ; chaque bouton a un nom prononcé.
- [ ] `/` dans la saisie : la liste des commandes est annoncée, ↑ ↓ annoncent l'option active, Entrée insère.
- [ ] Une réponse n'est pas lue jeton par jeton ; « Réponse terminée » est annoncé à la fin.
- [ ] Historique / Outils : le focus entre dans le panneau, Échap le ferme et revient au bouton.
- [ ] Bandeau « Données sensibles » : annoncé, focus sur « Masquer et envoyer ».

Firefox pour Android (≥ 142, via `web-ext run -t firefox-android` ou une version signée) :
- [ ] Le bouton de l'extension ouvre le chat dans un onglet ; envoi d'un message ; paramètres accessibles.
- [ ] Les entrées du clic droit sont absentes, sans erreur ; le bouton « Page » est masqué (mode onglet).

Reporter le résultat dans le `tasks.md` de la feature (« vérifié manuellement le … sur Firefox X »).

## 6. Limites connues à garder en tête

- Les tests e2e Playwright exécutent les pages de l'extension **hors du mécanisme d'extensions** (API `browser.*` simulée) ; `npm run test:firefox` installe la vraie extension mais ne pilote ni la barre latérale, ni le menu du clic droit, ni l'affichage des invites : voir la vérification manuelle ci-dessus. Signature et Android restent manuels.
- WebDriver et les pages `moz-extension://` : depuis Firefox 138, geckodriver doit être lancé avec `--allow-system-access` (fait par `firefox/webdriver.mjs`), et la navigation vers ces pages se fait depuis une page de l'extension (pas de `goto` direct).
- Chiffrement au repos (feature 031) : `saveConversation` est asynchrone (chiffrement) ; dans les tests de la barre latérale, attendre `app.flush()` avant de relire le stockage. Les champs chiffrés de la base documentaire le sont **hors** des transactions IndexedDB (une attente non-IndexedDB dans une transaction la termine).
- `scripting.executeScript({ files })` : chemins **absolus** (`/content/extract.js`) — Firefox résout un chemin relatif par rapport à la page appelante.
- Stratégie d'organisation (feature 035) : `store.loadConfig()` applique la stratégie ; utiliser `loadConfig({ policy: false })` pour tout ce qui écrit ou exporte la configuration (sinon les valeurs imposées ou les fournisseurs fournis seraient enregistrés). Dans les tests, `globalThis.__AICHAT_POLICY__` simule `storage.managed`.
- `data_collection_permissions` du manifeste : toute catégorie ajoutée ou retirée doit l'être aussi dans `welcome/welcome.html` et `PRIVACY.md` (le test `tests/welcome.test.js` échoue sinon). Sur addons.mozilla.org, coller `PRIVACY.md` comme politique de confidentialité.
- L'identifiant `browser_specific_settings.gecko.id` du projet est `hds-support@proton.me` (l'exemple `ai-chat-sidebar@example.com`, déjà pris sur addons.mozilla.org, est refusé par la CI). La variable de dépôt `AMO_ADDON_ID` est prioritaire si elle existe. Ne jamais changer un identifiant après une première signature ; les tests Firefox lisent l'identifiant dans le manifeste.
