# AI Chat Sidebar — extension Firefox

Chat avec des LLM dans la barre latérale de Firefox, avec **outils MCP**, **RAG** et **configuration libre des API** (URL + token).

- **Chat** en streaming (Markdown, blocs de code copiables, raisonnement repliable), historique des conversations, arrêt / régénération.
- **Fournisseurs IA** : tout service *compatible OpenAI* (OpenAI, Mistral, Groq, OpenRouter, Gemini, Ollama, LM Studio, vLLM, LiteLLM…) et l'API **Anthropic**. Vous saisissez l'URL de base et le token ; plusieurs fournisseurs coexistent.
- **Recherche web** : le modèle peut chercher sur Internet (`web_search`) et lire des pages (`web_fetch`), puis citer ses sources. Moteurs : DuckDuckGo (sans clé), SearXNG (votre instance), Brave Search (clé API). Bouton 🌐 dans la barre latérale pour l'activer/désactiver.
- **Limite de requêtes (HTTP 429)** : si l'API répond 429, le chat se met en attente (3 minutes par défaut, réglable) avec compte à rebours, puis propose de relancer la question ; relance automatique optionnelle.
- **Énergie et CO₂** : sous chaque réponse, une estimation de l'électricité consommée et des émissions, avec une analogie (« comme une ampoule LED de 10 W allumée 2 min »). Détails au clic : fourchette, tokens, taille du modèle, autres analogies, total de la conversation. Chiffres du fournisseur s'il les donne (Albert / OpenGateLLM), sinon méthode au choix dans Paramètres → Général : **EcoLogits** (modèle détaillé GPU + serveur + refroidissement) ou **SAEF** de SOMA AI (forfait par 1 000 tokens selon 3 classes de taille, cartes graphiques seules, chiffres environ 4 fois plus bas). La méthode utilisée est affichée à côté du résultat ; zone électrique réglable.
- **Envoi par e-mail** : bouton « E-mail » sous chaque réponse → formulaire (destinataires, copie, objet, texte, question incluse ou non) → **votre messagerie** s'ouvre avec le brouillon (lien `mailto:`), vous vérifiez et envoyez. L'extension n'envoie rien elle-même et le modèle ne peut pas déclencher d'envoi. Texte long (> 2 000 caractères de lien) : copié dans le presse-papiers à coller.
- **Titre configurable** : Paramètres → Général → Affichage → « Titre de l'application » (barre latérale, popup, onglet, info-bulle du bouton, page de paramètres).
- **Popup ou barre latérale** : le bouton de la barre d'outils ouvre le chat dans une fenêtre popup ou dans la barre latérale (réglage dans Paramètres → Général → Affichage).
- **Discuter de la page ouverte** : bouton 📄 « Page » (ou clic droit → « Discuter de cette page ») : le texte de la page — ou de la sélection — accompagne votre question (puce retirable au-dessus de la saisie, taille affichée, troncature signalée).
- **Clic droit sur une sélection** : Expliquer, Résumer, Traduire en français, Reformuler — la barre latérale s'ouvre et répond aussitôt. Clic droit sur une page : Discuter de cette page, Résumer cette page.
- **Base documentaire en naviguant** : clic droit → « Ajouter cette page / la sélection à la base documentaire » : le texte et son adresse sont indexés en un clic dans la collection « Navigation » (réglable) ; réajouter la même page remplace l'ancienne version. **Pages à jour** : date de capture affichée, « Mettre à jour » relit la page, « Vérifier les pages capturées » signale celles qui ont changé (inchangée / modifiée / inaccessible) et les met à jour en un clic.
- **Outils MCP** : serveurs distants en *Streamable HTTP* (repli automatique sur l'ancien transport HTTP+SSE). **Ressources** (le modèle peut les lister et les lire) et **prompts** (proposés dans le panneau Outils, avec leurs arguments, insérés dans la saisie) quand le serveur les annonce.
- **RAG** : collections locales (import **PDF** avec numéros de page, **Word .docx**, **OpenDocument .odt/.odp**, **PowerPoint .pptx**, texte/Markdown/HTML/CSV/JSON/code, ChromaDB ; recherche hybride BM25 + embeddings) et services RAG HTTP externes. Le modèle les interroge via un outil, ou les extraits sont injectés automatiquement.
- **Citations cliquables** : les renvois `[1]`, `[2]` des réponses ouvrent l'extrait cité (document, collection, page, lien vers la source) dans une liste « Sources » repliable, conservée avec la conversation ; mots de la recherche surlignés et « Voir dans le document » (passage cité dans son contexte). Une conversation peut être limitée à certains documents.
- **Données sensibles masquées avant envoi** : adresses e-mail, téléphones, IBAN, numéros de sécurité sociale, cartes bancaires, clés d'API et adresses IP sont détectés localement ; un bandeau propose « Masquer et envoyer » (le fournisseur reçoit `[E-MAIL 1]`, `[IBAN 1]`…, vous voyez toujours les vraies valeurs), « Envoyer tel quel » ou « Annuler ». Mode automatique ou désactivé au choix ; fournisseurs locaux exemptés par défaut.
- **Termes personnels et assistant confidentiel** : vos propres termes (clients, projets, motifs comme `/DOS-\d{6}/`) sont masqués comme les données sensibles, y compris — en option — dans les résultats d'outils et extraits documentaires. Un assistant « confidentiel » n'utilise que des fournisseurs, outils et embeddings locaux (badge « 🔒 Local ») : rien ne quitte la machine.
- **Fichiers joints** : 📎 ou glisser-déposer d'un PDF, document Office, tableur, EPUB ou fichier texte pour poser une question dessus, sans l'ajouter à la base (possible en un clic).
- **Modifier une question et relancer** : la suite est conservée comme version, consultable avec « ‹ 1/2 › ».
- **Historique** : recherche dans le contenu des conversations (sans accents ni casse, avec extrait), export **Markdown** d'une conversation, export **JSON** de toutes. **Durée de conservation** réglable (Paramètres → Général : illimitée, 7 jours… 1 an) : les conversations plus anciennes sont supprimées à l'ouverture.
- **Export en document** : « Exporter » sous chaque réponse, ou sur une conversation de l'historique → **OpenDocument (.odt)** ou **Word (.docx)**, avec titres, listes, tableaux, code, liens et sources citées ; fichier produit localement, sans bibliothèque ni envoi.
- **Tableaux vers tableur** : sous chaque tableau d'une réponse, « Tableau → CSV · ODS · XLSX » (nombres reconnus, aucune formule créée).
- **Prompts personnels** : tapez `/` dans la saisie pour insérer un prompt enregistré ; variables `{saisie}`, `{date}`, `{heure}`, `{page}`, `{sélection}` (la page ou la sélection est jointe). **Prompts à variables** : `{destinataire}`, `{ton=courtois}` (valeur par défaut), `{ton:formel|amical}` (liste), `{contexte+}` (plusieurs lignes) ouvrent un petit formulaire avant l'insertion. Le texte est inséré, jamais envoyé seul.
- **Assistants** : prompt système, fournisseur et modèle, collections documentaires, recherche web et serveurs MCP regroupés par usage (« Juriste », « Rédaction »…), choisis en un clic en haut du chat.
- **Longues conversations** : compteur de tokens (taille envoyée / limite du modèle) ; près de la limite, les anciens échanges sont résumés par le même fournisseur au lieu de provoquer une erreur — l'historique affiché reste complet.
- **Sauvegarde chiffrée** : un fichier `.aichat-backup` (AES-256-GCM, phrase de passe) avec configuration et clés, prompts et assistants, conversations, collections avec embeddings et bilan énergie, pour changer de poste ou de profil.
- **Bilan énergie cumulé** : Paramètres → Énergie (aujourd'hui, 7 jours, mois, total, par modèle, 30 derniers jours, export CSV), **budget mensuel** avec alertes à 80 % et 100 %, suggestion d'un modèle plus léger pour les questions simples (appliquée seulement si vous cliquez).
- **Coût en euros** : saisissez les tarifs de vos modèles (€ par million de tokens, dans chaque fournisseur) ; le coût s'affiche sous chaque réponse (« 💶 ≈ 0,002 € »), dans le bilan (jour, semaine, mois, par modèle, CSV), avec un **budget mensuel en euros** et ses alertes.
- **Documents uniquement** : panneau Outils (ou par assistant) → « Répondre uniquement à partir des documents » : sans extrait pertinent, la question n'est pas envoyée et l'assistant le dit ; sinon le modèle doit citer `[n]` et les phrases sans source sont signalées sous la réponse.
- **Journal des envois** : Paramètres → Général → « Journal des envois » : date, fournisseur, modèle, taille, données masquées, outils, sources, résultat, énergie et coût de chaque question — **jamais le contenu** ; chiffré, soumis à la durée de conservation, exportable en CSV (registre RGPD, audit).
- **Configuration imposée par l'organisation** : un administrateur peut fixer par les **stratégies d'entreprise de Firefox** (`policies.json`, GPO, Intune) les fournisseurs autorisés ou fournis, le mode confidentiel, la recherche web, les serveurs MCP, la durée de conservation maximale, le contrôle des données sensibles et le journal des envois. Voir [INSTALL.md](INSTALL.md#8-déploiement-en-organisation).
- **Transparence** : à l'installation, une page d'accueil explique les catégories de données annoncées par Firefox (ce qui est envoyé, à qui, quand) ; elle reste accessible depuis Paramètres → Général. Voir aussi [`PRIVACY.md`](PRIVACY.md).
- **Accessibilité** : navigation complète au clavier, compatible lecteurs d'écran ; audit automatique axe-core (WCAG 2.1 AA) en CI.

## Téléchargement

Les paquets sont générés par la CI et attachés aux **Releases** du dépôt GitHub créées par release-please (voir [CI/CD](#cicd-et-gestion-des-versions-release-please)) :

| Fichier | Lien (dernière version) | Usage |
|---|---|---|
| Extension signée par Mozilla (`.xpi`) | [ai_chat_sidebar-signed.xpi](../../releases/latest/download/ai_chat_sidebar-signed.xpi) | installation permanente dans tout Firefox (si la signature est configurée dans la CI) |
| Extension non signée (`.xpi`) | [ai_chat_sidebar.xpi](../../releases/latest/download/ai_chat_sidebar.xpi) | test temporaire, Firefox Developer Edition / Nightly / ESR |
| Extension non signée (`.zip`) | [ai_chat_sidebar.zip](../../releases/latest/download/ai_chat_sidebar.zip) | même contenu que le `.xpi` non signé |

Toutes les versions, avec leurs fichiers numérotés (`ai_chat_sidebar-X.Y.Z.xpi`, `…-X.Y.Z.zip`, `…-X.Y.Z-signed.xpi`) : [page des Releases](../../releases).

Les liens ci-dessus sont relatifs au dépôt : ils fonctionnent tels quels sur GitHub une fois une première Release publiée. Hors GitHub, remplacez-les par l'adresse complète `https://github.com/<propriétaire>/<dépôt>/releases/latest/download/<fichier>`.
Sur GitLab, les fichiers sont dans les artefacts du job `release` : `https://gitlab.com/<groupe>/<projet>/-/jobs/artifacts/<tag>/raw/dist/ai_chat_sidebar-X.Y.Z.xpi?job=release`.
Pour les générer localement : `npm run build` (zip dans `dist/`), puis copie en `.xpi` — ou `docker build --output type=local,dest=dist .`. Mode d'emploi détaillé : [INSTALL.md](INSTALL.md).

## Installation

Prérequis : Firefox ≥ 140 (bureau).

**Test rapide (temporaire)** : `about:debugging#/runtime/this-firefox` → « Charger un module complémentaire temporaire… » → sélectionner `manifest.json`.

**Avec web-ext** : `npm install` puis `npm start` (lance un Firefox de développement avec l'extension).

**Paquet** : `npm run build` produit `dist/*.zip`. Pour une installation permanente il faut le faire signer (AMO, « non répertorié » suffit pour un usage personnel).
Avant de publier, changez l'identifiant `browser_specific_settings.gecko.id` dans `manifest.json` et relisez `data_collection_permissions` (à tenir en accord avec `welcome/welcome.html` et `PRIVACY.md`, utilisable comme politique de confidentialité sur addons.mozilla.org).

Seuls les modèles de **génération de texte** sont proposés pour discuter : les modèles d'embeddings, de reranking, audio ou image sont repérés (par le champ `type` de l'API quand il existe, sinon par leur nom) et exclus de la liste et du choix automatique ; les embeddings se choisissent dans l'onglet RAG. Dans la barre latérale, changer de **fournisseur** recharge aussitôt la liste des modèles de ce fournisseur (interrogée sur son API si elle n'est pas encore connue) et reprend le dernier modèle utilisé avec lui. La liste déroulante **Modèle** propose les modèles du fournisseur choisi ; le bouton ↻ la met à jour depuis l'API (`/models`), et « Autre modèle… » permet de saisir un nom à la main.

Le bouton de la barre d'outils (ou `Alt+Maj+Y`) ouvre la barre latérale. À la première installation, la page de paramètres s'ouvre.

## Docker (tests, lint, empaquetage, signature)

Le `Dockerfile` produit les paquets sans rien installer sur votre machine (Node 22 ; `ARG NODE_VERSION` pour en changer) :

```
docker build --output type=local,dest=dist .          # tests + lint, puis dist/*.xpi et dist/*.zip
docker build --target check .                         # tests + lint seuls (CI)
docker build --target signed \
  --secret id=amo_key,env=WEB_EXT_API_KEY --secret id=amo_secret,env=WEB_EXT_API_SECRET \
  --output type=local,dest=signed .                   # paquet signé par Mozilla
```
Le paquet n'est produit que si les tests et le lint passent. Les clés AMO passent par des secrets BuildKit : elles ne sont ni dans l'image ni dans son historique. La signature exige un `gecko.id` à vous dans `manifest.json`. L'image ne sert qu'à fabriquer des fichiers ; elle n'exécute pas Firefox.

## CI/CD et gestion des versions (release-please)

Le workflow GitHub `.github/workflows/ci.yml` gère les versions avec [release-please](https://github.com/googleapis/release-please) :

1. **check** : `npm test` + `npm run lint`, sur chaque push et chaque demande de fusion.
1. **e2e** : tests de bout en bout Playwright (`e2e/`) dans **Chromium et Firefox** : ajout d'un fournisseur et chargement des modèles, clé chiffrée et masquée, chat en flux et rendu Markdown, indicateur énergie / CO₂, envoi par e-mail, protection contre le HTML injecté, mot de passe principal, titre, affichage en largeur de barre latérale. **release-please n'est lancé que si ces tests passent.**
2. **package** : `dist/*.zip` et son double `dist/*.xpi`, après contrôle qu'aucun fichier de développement n'y figure, publiés comme artefacts du pipeline.
3. **release-please**, à chaque push sur `main` : lit les messages de commit au format [Conventional Commits](https://www.conventionalcommits.org/fr/) et tient à jour une **Release PR** qui calcule la prochaine version, met à jour `CHANGELOG.md`, `package.json`, `package-lock.json` et la `version` de **`manifest.json`** (le plugin Firefox), déclarée dans `extra-files` de `release-please-config.json`. Le job **check** échoue si ces versions divergent.
   - `fix: …` → version corrective (1.4.0 → 1.4.1) ;
   - `feat: …` → version mineure (1.4.0 → 1.5.0) ;
   - `feat!: …` ou `BREAKING CHANGE:` → version majeure (1.4.0 → 2.0.0) ;
   - `docs:`, `chore:`, `test:`… → pas de nouvelle version.
4. **publish** : quand la Release PR est fusionnée, release-please crée le tag `vX.Y.Z` et la Release GitHub ; ce job construit alors le plugin **en lui donnant la version du tag** (`manifest.json` → `X.Y.Z`, refus d'une version que Firefox n'accepte pas), le signe si les secrets `AMO_API_KEY` / `AMO_API_SECRET` existent, et attache à la Release `ai_chat_sidebar-X.Y.Z.zip`, `.xpi`, `-signed.xpi` et leurs copies à nom stable (liens de la section [Téléchargement](#téléchargement)).

À configurer une fois dans le dépôt GitHub :
- *Settings → Actions → General → Workflow permissions* : cocher **Allow GitHub Actions to create and approve pull requests** (sinon la Release PR ne peut pas être ouverte) ;
- *(facultatif)* secret `RELEASE_PLEASE_TOKEN` (jeton personnel) : avec le jeton par défaut, la Release PR ne déclenche pas les tests ;
- *(facultatif)* secrets `AMO_API_KEY` / `AMO_API_SECRET` pour la signature, **et un identifiant de module à vous** : variable de dépôt `AMO_ADDON_ID` (*Settings → Secrets and variables → Actions → Variables*, prioritaire) ou `browser_specific_settings.gecko.id` dans `manifest.json`. L'identifiant d'exemple `ai-chat-sidebar@example.com` est déjà pris sur addons.mozilla.org (« Duplicate add-on ID found ») : le job s'arrête avant d'appeler Mozilla s'il est encore en place. Les paquets non signés sont attachés à la Release avant la tentative de signature.

La version de départ est dans `.release-please-manifest.json` (`1.4.0`). Ne modifiez plus la version à la main : release-please s'en charge.
`.gitlab-ci.yml` (GitLab) reste sur l'ancien fonctionnement : tests, paquets, puis signature et artefacts sur un tag `vX.Y.Z` créé à la main.

## Configuration

### 1. Fournisseur IA (Paramètres → Fournisseurs IA)

« Ajouter un fournisseur », choisissez un préréglage (ou « Personnalisé »), renseignez le token, puis **« Tester et charger les modèles »**. Firefox demandera l'autorisation d'accéder à ce serveur : c'est nécessaire pour que les requêtes partent (l'extension ne demande aucun accès réseau à l'installation).

| Service | Type | URL de base |
|---|---|---|
| OpenAI | compatible OpenAI | `https://api.openai.com/v1` |
| Anthropic | Anthropic | `https://api.anthropic.com` |
| Mistral | compatible OpenAI | `https://api.mistral.ai/v1` |
| Groq | compatible OpenAI | `https://api.groq.com/openai/v1` |
| OpenRouter | compatible OpenAI | `https://openrouter.ai/api/v1` |
| Albert API (DINUM) | compatible OpenAI | `https://albert.api.etalab.gouv.fr/v1` — clé créée sur le Playground Albert (connexion ProConnect, agents publics) |
| MirAI API (ministère de l'Intérieur) | compatible OpenAI | `https://api.mirai.interieur.gouv.fr/v1` — API interne du ministère et de ses partenaires ; URL et jeton à confirmer auprès de votre référent |
| Ollama | compatible OpenAI | `http://localhost:11434/v1` |
| LM Studio | compatible OpenAI | `http://localhost:1234/v1` |

Les URLs sont celles des préréglages ; vérifiez-les dans la documentation de votre fournisseur si une requête échoue.

**Ollama** : s'il répond `403`, démarrez-le avec `OLLAMA_ORIGINS="moz-extension://*"` puis redémarrez le service.
Des en-têtes HTTP supplémentaires peuvent être ajoutés par fournisseur (organisation, version d'API…).

### 1 bis. Recherche web (Paramètres → Général → Recherche web)

Cochez « Activer la recherche web », choisissez le moteur et cliquez sur **« Tester la recherche »**. Firefox demande l'accès aux sites : « tous les sites » si la lecture de pages (`web_fetch`) est autorisée, sinon uniquement le moteur de recherche. Le bouton 🌐 de la barre latérale active/désactive rapidement les outils web.

- **DuckDuckGo** : aucune clé, mais le service peut demander une vérification en cas d'usage intensif.
- **SearXNG** : indiquez l'URL de l'instance ; le format JSON doit être activé (`search.formats: [html, json]`).
- **Brave Search** : clé API requise.
- `web_fetch` refuse les adresses locales/privées (localhost, 192.168.x.x, `.local`, métadonnées cloud…) et les redirections vers elles. Chaque appel reste soumis à confirmation : une page lue peut contenir des instructions malveillantes, et l'URL demandée est visible dans la carte d'outil avant exécution.
- Les requêtes de recherche et les pages lues transitent par le moteur / les sites concernés, pas par un serveur de l'extension.

### 1 ter. Limite de requêtes HTTP 429 (Paramètres → Général)

Quand l'API renvoie `429`, le message n'est pas perdu : une boîte « Mise en attente » affiche un compte à rebours (défaut **180 s**, réglable de 1 à 3600 s). Si le serveur envoie un en-tête `Retry-After` plus long, il est respecté (plafonné à 1 h). À la fin du délai, le bouton **Relancer** reprend la même question avec le fournisseur et le modèle alors sélectionnés ; **Relancer maintenant** passe outre l'attente et **Annuler** abandonne. L'option « Relancer automatiquement » le fait seule (3 fois au plus). Le délai est ignoré si vous envoyez un autre message ou changez de conversation. Le compte à rebours s'arrête si la barre latérale ou le popup est fermé.

### 2. Outils MCP (Paramètres → Outils MCP)

Ajoutez l'URL du serveur (ex. `https://exemple.org/mcp`) et, si besoin, un token (envoyé en `Authorization: Bearer …`) ou des en-têtes. **« Tester la connexion »** liste les outils découverts.
Serveur protégé par **OAuth** : « Tester la connexion » le détecte et propose **« Se connecter »** (fenêtre de connexion du service, enregistrement automatique de l'extension quand le service le permet, sinon identifiant client à saisir). Les jetons sont chiffrés et renouvelés automatiquement ; « Se déconnecter » les efface.
Si le serveur annonce des **ressources**, deux outils s'ajoutent (« Lister les ressources », « Lire une ressource », soumis à confirmation comme les autres) ; les contenus binaires sont décrits, jamais transmis au modèle. S'il annonce des **prompts**, ils apparaissent dans le panneau Outils de la barre latérale : un clic (et ses arguments) place le texte dans la zone de saisie, à relire avant d'envoyer.
Une extension ne peut pas lancer de processus local : un serveur MCP « stdio » doit être exposé via un pont HTTP.

### 3. RAG (Paramètres → RAG)

- **Collections locales** : créez une collection, importez des fichiers ou collez du texte. Formats lus : **PDF** (texte, numéro de page conservé pour les citations), **.docx**, **.odt**, **.pptx**, **.odp**, tableurs **.xlsx** et **.ods** (une section par feuille, une ligne par ligne), livres **EPUB** (sans DRM), texte, Markdown, HTML, CSV, JSON, code. Non lus, avec un message explicite : PDF scannés (pas de reconnaissance de caractères), PDF protégés par mot de passe, anciens formats `.doc` / `.ppt` / `.xls`. La lecture des PDF utilise [pdf.js](https://mozilla.github.io/pdf.js/) (Mozilla, Apache-2.0), embarqué tel quel dans `vendor/pdfjs/`.
- **Import d'un dossier** : « Importer un dossier » importe tous les fichiers lisibles des sous-dossiers (chemins relatifs comme noms ; fichiers cachés et `node_modules` ignorés ; 2 000 fichiers / 500 Mo au plus).
- **Ajouts depuis le navigateur** : clic droit sur une page ou une sélection → « Ajouter … à la base documentaire ». Collection de destination : Paramètres → RAG → « Ajouts depuis le navigateur » (par défaut « Navigation », créée et activée au premier ajout).
- **Pages capturées à jour** : dans « Gérer les documents », chaque page affiche son adresse et sa date de capture. « Mettre à jour » la relit à son adresse (accès au site demandé au clic, lecture sans cookies) ; « Vérifier les pages capturées » compare chaque page à sa version enregistrée (ressemblance du texte, seuil 85 %) puis « Mettre à jour les pages modifiées » les remplace. Les extraits sélectionnés ne sont pas concernés ; une page réservée aux personnes connectées ou sur un intranet (adresse privée) apparaît « inaccessible » : recapturez-la par le clic droit.
- **Import ChromaDB** : sélectionnez la base `chroma.sqlite3` (dossier de persistance de Chroma ≥ 0.4, jusqu'à 500 Mo) ou un export JSON/JSONL (`collection.get(include=["documents","metadatas"])`, liste d'objets `{id, document, metadata}`). Les enregistrements sont regroupés en un document par source (métadonnée `source`, `file_path`, `url`…), remis dans l'ordre (`chunk_index`…) puis ré-indexés avec les paramètres de la collection. **Les vecteurs de Chroma ne sont pas repris** : ils proviennent d'un autre modèle, or les questions doivent être encodées par le même modèle que les extraits. Si la base est en mode WAL, fermez Chroma avant l'import pour que tout soit écrit dans le fichier.
- **Embeddings** (optionnel) : choisissez un fournisseur compatible OpenAI et un modèle d'embeddings. Sans cela, la recherche est lexicale (BM25) ; avec, elle devient hybride. Le modèle est mémorisé dans chaque collection à sa création ; « Réindexer » permet de changer.
- **Services RAG distants** : URL en POST, modèle de corps JSON (`{{query}}`, `{{top_k}}`), chemin du résultat. Ils deviennent des outils au même titre que MCP.

Dans la barre latérale, le bouton **Outils** permet d'activer/désactiver chaque outil, de cocher les collections utilisables et d'activer l'injection automatique des extraits.

## Sécurité et confidentialité

- **Données sensibles** : contrôlées avant chaque envoi (Paramètres → Général → Données sensibles) ; la table des marqueurs reste dans la conversation locale. Limite : noms, adresses postales et résultats d'outils ne sont pas filtrés.
- **Sauvegardes** : chiffrées de bout en bout par votre phrase de passe (PBKDF2 600 000 itérations, AES-256-GCM, en-tête authentifié) ; les autorisations « toujours autoriser » ne sont jamais restaurées.
- **Lecture des pages** : jamais en arrière-plan. Le texte d'une page n'est lu qu'à votre demande (entrée du menu du clic droit — autorisation temporaire `activeTab`, sans accès permanent — ou bouton « Page », qui demande l'accès aux sites une fois, refusable). Il part vers le fournisseur IA choisi, délimité et signalé au modèle comme une donnée (une page peut contenir des instructions piégées). Les champs de formulaire (mots de passe…) ne sont jamais lus. Permissions du manifeste : `menus`, `activeTab`, `scripting`, `identity` (fenêtre de connexion OAuth des serveurs MCP) — aucune n'affiche d'avertissement à l'installation ; les données transmises sont déclarées à Firefox (`data_collection_permissions` : `personalCommunications`, `authenticationInfo`, `websiteContent`) ; Firefox les présente comme une « collecte » dans sa fenêtre d'installation, dont le texte n'est pas modifiable : la page d'accueil de l'extension et [`PRIVACY.md`](PRIVACY.md) précisent qu'elles ne vont qu'aux services que vous configurez.

- L'extension n'a **pas de serveur propre** : vos messages, extraits RAG et résultats d'outils ne vont qu'aux URLs que vous configurez.
- **Chiffrement au repos** : en plus des clés API, le contenu et les titres des conversations, les termes à masquer et les noms, adresses et textes de la base documentaire sont chiffrés avec la même clé. Avec un mot de passe principal, ils sont illisibles tant qu'il n'est pas saisi (historique « 🔒 verrouillé ») ; le perdre fait perdre ces données. Restent en clair : dates, tailles, embeddings (vecteurs) et noms de collections.
- Les **clés API sont chiffrées** (AES-256-GCM) dans le profil Firefox et envoyées uniquement à leur URL. Par défaut, la clé de chiffrement est propre au navigateur et non exportable (elle protège le stockage, les exports et les sauvegardes, mais pas une copie complète du profil). Avec un **mot de passe principal** (Paramètres → Général → Protection des clés API ; PBKDF2-SHA-256, 600 000 itérations), les clés sont illisibles sans lui ; il est demandé une fois par session du navigateur, et sa perte oblige à ressaisir les clés. Les clés s'affichent masquées (`sk-a…1234`) avec des boutons **Afficher** et **Copier**. L'export de configuration exclut les clés par défaut.
- **Confirmation avant chaque exécution d'outil** (activée par défaut ; « Toujours autoriser » par outil). Le résultat d'un outil ou un document peut contenir des instructions malveillantes (*prompt injection*) : un prompt système demande au modèle de les traiter comme des données, mais la confirmation reste la vraie protection.
- Le rendu Markdown ne passe jamais par `innerHTML` ; seuls les liens `http(s)`/`mailto` sont cliquables et les images distantes ne sont jamais chargées (pas de pixel espion).
- Pour MCP en HTTP+SSE, l'endpoint annoncé par le serveur doit rester sur la même origine (sinon le token pourrait fuiter).
- Une URL `http://` vers un hôte non local déclenche un avertissement.
- `web_fetch` demande **toujours** confirmation (« Toujours autoriser » n'est pas proposé) : une page piégée pourrait sinon faire ouvrir au modèle une URL contenant vos données. Vérifiez l'URL avant d'accepter. Le filtre d'adresses privées couvre IPv4/IPv6 (y compris `localhost.`, `[::ffff:127.0.0.1]`, CGNAT, multicast), mais pas un nom de domaine public pointant vers une IP privée, ni une redirection vers une adresse privée (la requête part avant le contrôle de l'URL finale ; sa réponse est refusée).
- L'import d'une configuration ne réutilise un token local que si l'élément importé vise **la même origine** ; il ne peut ni désactiver les confirmations ni pré-autoriser des outils. N'importez que des fichiers de confiance : ils peuvent ajouter des serveurs et modifier le prompt système.
- Les requêtes authentifiées suivent les redirections HTTP : un serveur configuré pourrait renvoyer vers un tiers ; la norme Fetch prévoit le retrait de `Authorization` lors d'une redirection vers une autre origine, mais pas celui des en-têtes personnalisés (`x-api-key`, en-têtes ajoutés). N'utilisez que des serveurs de confiance.

## Architecture

```
manifest.json            MV3, sidebar_action, permissions optionnelles
background.js            bouton de barre d'outils, menu du clic droit
content/extract.js       lecture du texte d'une page (injectée à la demande)
lib/pagecontext.js       contexte de page / sélection pour le modèle, actions du menu
lib/docextract.js        extraction PDF (pdf.js), DOCX, ODT, PPTX, ODP
vendor/pdfjs/            pdf.js (copie conforme épinglée, licence Apache-2.0)
lib/llm.js               clients OpenAI-compatible / Anthropic (streaming, tools, modèles, embeddings)
lib/mcp.js               client MCP (Streamable HTTP + HTTP/SSE)
lib/tools.js             registre d'outils : MCP, rag_search local, RAG HTTP
lib/agent.js             boucle LLM ↔ outils, confirmations, annulation
lib/web.js               recherche web (DuckDuckGo, SearXNG, Brave) et lecture de pages
lib/chroma.js            import ChromaDB (lecteur SQLite intégré, export JSON)
lib/rag.js, ragdb.js     découpage, BM25, cosinus, RRF ; stockage IndexedDB (champs texte chiffrés)
lib/docwriter.js         export .odt / .docx (Markdown → XML → ZIP, sans bibliothèque)
lib/pagerefresh.js       pages capturées à jour (relecture, comparaison, remplacement)
lib/policy.js            stratégie de l'organisation (storage.managed ← policies.json)
lib/grounding.js         documents uniquement (pertinence, consigne, contrôle des citations)
lib/sendlog.js           journal des envois (métadonnées, CSV)
lib/sheetwriter.js       tableaux vers CSV / ODS / XLSX
lib/cost.js              coût en euros d'après les tarifs saisis
lib/markdown.js, dom.js  rendu sûr, helpers DOM
sidebar/                 interface de chat
options/                 paramètres
welcome/                 page d'accueil (données transmises), ouverte à l'installation
tests/                   tests node:test ; e2e/ : Playwright ; firefox/ : extension installée dans un vrai Firefox
```

## Développement

Les règles et la méthode de travail (Spec-Driven Development selon Spec Kit, commandes, conventions de commit) pour les humains comme pour les agents de code sont dans [AGENTS.md](AGENTS.md) ; principes : [constitution](.specify/memory/constitution.md) ; spécifications : [specs/](specs/README.md).

```
npm install
npm test        # sse, llm, mcp, rag, agent, markdown, sidebar (jsdom), options (jsdom)
npm run lint    # web-ext lint
npx playwright install chromium firefox   # une fois
npm run test:e2e   # tests de bout en bout (E2E_BROWSERS=chromium pour un seul navigateur)
npm run test:firefox  # extension installée dans un vrai Firefox (FIREFOX_BIN, GECKODRIVER ; sinon : sh firefox/install-firefox.sh)
```

Les tests utilisent de faux serveurs HTTP locaux (OpenAI, Anthropic, MCP Streamable/SSE, embeddings, RAG), `fake-indexeddb` et `jsdom` : ils exécutent les vraies pages `sidebar.html` / `options.html`. `npm run test:firefox` installe l'extension dans un vrai Firefox (WebDriver) : manifeste, script de fond, demandes d'autorisation, pdf.js sous la CSP, lecture d'une page. Restent à vérifier à la main (liste dans [AGENTS.md](AGENTS.md)) : la vraie barre latérale, le menu du clic droit, l'affichage des invites d'autorisation et Android.

## Limites connues

- Pas de reconnaissance de caractères (PDF scannés), ni d'anciens formats Office ou de tableurs en entrée RAG ; pas de pièces jointes ni d'images dans le chat.
- Pages illisibles par une extension : pages internes de Firefox (`about:`), lecteur PDF intégré, boutique d'extensions, certains sites protégés.
- Le streaming s'arrête si la barre latérale ou le popup est fermé pendant une réponse (le popup se ferme dès qu'on clique ailleurs : préférez la barre latérale ou « Ouvrir dans un onglet » pour les réponses longues).
- La recherche web passe par les outils : le modèle doit supporter l'appel d'outils. Les outils de recherche intégrés des fournisseurs (OpenAI, Anthropic) ne sont pas utilisés.
- MCP : outils, ressources et prompts ; pas de *sampling*, d'*elicitation* ni d'abonnement aux ressources.
- Les recherches RAG chargent la collection en mémoire : prévu pour quelques milliers d'extraits, pas pour des corpus massifs.
- Firefox pour Android : le chat s'ouvre dans un onglet ; pas de menu du clic droit (vérification manuelle uniquement).

---

Code, tests et documentation réalisés avec l'assistance de Claude (Anthropic), via Claude Code. Modèles configurés au fil du projet : Claude Sonnet 5.5 (`claude-sonnet-5-5`) puis Claude Opus 5.5 (`claude-opus-5-5`).

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>  
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
