# Manuel d'installation — AI Chat Sidebar (extension Firefox)

Version du document : 1.4.0 — novembre 2026

AI Chat Sidebar ajoute à Firefox un chat avec des modèles d'IA (API compatibles OpenAI, Anthropic, Ollama, Albert…), des outils MCP, une base documentaire (RAG), la recherche web et un indicateur énergie / CO₂.

---

## Sommaire

1. [Prérequis](#1-prérequis)
2. [Choisir le bon fichier](#2-choisir-le-bon-fichier)
3. [Installer sur ordinateur](#3-installer-sur-ordinateur)
4. [Installer sur Android](#4-installer-sur-android)
5. [Premier démarrage : configurer un fournisseur d'IA](#5-premier-démarrage--configurer-un-fournisseur-dia)
6. [Fonctions optionnelles](#6-fonctions-optionnelles)
7. [Mettre à jour](#7-mettre-à-jour)
8. [Déploiement en organisation](#8-déploiement-en-organisation)
9. [Désinstaller](#9-désinstaller)
10. [Dépannage](#10-dépannage)
11. [Données et sécurité](#11-données-et-sécurité)

---

## 1. Prérequis

| Élément | Exigence |
|---|---|
| Firefox pour ordinateur | version **140** ou plus récente (Windows, macOS, Linux) |
| Firefox pour Android | version **142** ou plus récente (fonctionnement non testé) |
| Firefox pour iPhone / iPad | **non pris en charge** (Firefox iOS n'accepte pas les extensions) |
| Compte chez un fournisseur d'IA | une URL d'API et, le plus souvent, un token (clé API) |

Pour vérifier votre version : menu ☰ → **Aide** → **À propos de Firefox**.

---

## 2. Choisir le bon fichier

| Fichier | Contenu | Usage |
|---|---|---|
| `ai_chat_sidebar-1.4.0-signed.xpi` | extension **signée par Mozilla** | installation permanente dans tout Firefox |
| `ai_chat_sidebar-1.4.0.xpi` | extension **non signée** | test temporaire, ou Firefox Developer Edition / Nightly / ESR |
| `ai_chat_sidebar-1.4.0.zip` | identique au `.xpi` non signé | même usage (Firefox accepte aussi le `.zip`) |
| `ai_chat_sidebar-source.zip` | code source complet | développement, CI, signature |

> **Firefox « standard » refuse les extensions non signées.** Pour une installation permanente, utilisez la version signée (voir [Faire signer l'extension](#faire-signer-lextension)).

---

## 3. Installer sur ordinateur

### Option A — Version signée (recommandée, permanente)

1. Ouvrez Firefox.
2. Glissez-déposez le fichier `…-signed.xpi` dans une fenêtre Firefox.
   *Ou* : menu ☰ → **Extensions et thèmes** (`about:addons`) → roue dentée ⚙ → **Installer un module depuis un fichier…** → choisissez le `.xpi`.
3. Cliquez sur **Ajouter** dans la fenêtre de confirmation.
4. La page de paramètres de l'extension s'ouvre automatiquement : passez à l'[étape 5](#5-premier-démarrage--configurer-un-fournisseur-dia).

Conseil : épinglez le bouton **AI Chat** dans la barre d'outils (icône puzzle 🧩 → roue dentée à côté d'AI Chat → **Épingler à la barre d'outils**).

### Option B — Test temporaire (non signée, tout Firefox)

L'extension reste installée jusqu'à la fermeture de Firefox.

1. Tapez `about:debugging#/runtime/this-firefox` dans la barre d'adresse.
2. Cliquez sur **Charger un module complémentaire temporaire…**.
3. Sélectionnez le fichier `.xpi` ou `.zip` (ou le fichier `manifest.json` d'un dossier décompressé).

### Option C — Installation permanente sans signature

Uniquement avec **Firefox Developer Edition**, **Nightly** ou **ESR** (impossible avec la version standard) :

1. Tapez `about:config`, acceptez l'avertissement.
2. Recherchez `xpinstall.signatures.required` et passez la valeur à **false**.
3. Installez le `.xpi` comme à l'option A.

> Cette option désactive une protection de Firefox pour **toutes** les extensions : à réserver à un poste de développement.

### Faire signer l'extension

1. Dans `manifest.json`, remplacez l'identifiant d'exemple `ai-chat-sidebar@example.com` (clé `browser_specific_settings.gecko.id`) par un identifiant à vous, par exemple `ai-chat-sidebar@votre-domaine.fr`. Il ne devra plus changer.
2. Créez vos clés d'API sur <https://addons.mozilla.org/developers/addon/api/key/> (compte Mozilla requis).
3. Depuis le code source :
   ```bash
   npm ci
   export WEB_EXT_API_KEY="user:12345:67"     # « émetteur JWT »
   export WEB_EXT_API_SECRET="votre-secret"   # « secret JWT »
   npm run sign
   ```
   Le fichier signé est créé dans `web-ext-artifacts/`.
   *Autres possibilités* : la CI (secrets `AMO_API_KEY` / `AMO_API_SECRET` et variable `AMO_ADDON_ID` ; signature à chaque Release créée par release-please) ou Docker (`docker build --target signed …`, voir le README).
4. Chaque signature exige un **numéro de version nouveau** (`version` dans `manifest.json`).

---

## 4. Installer sur Android

1. Copiez le fichier **signé** `…-signed.xpi` sur le téléphone.
2. Dans Firefox : **Paramètres** → **À propos de Firefox** → touchez **5 fois** le logo Firefox (menu de débogage).
3. Revenez dans **Paramètres** → **Installer l'extension depuis un fichier** → choisissez le `.xpi` → **Ajouter**.

Particularités sur mobile :
- pas de barre latérale : le bouton AI Chat ouvre le chat **dans un onglet** ;
- le raccourci clavier n'existe pas ;
- l'affichage sur petit écran n'a pas été testé.

Pour tester sans signature : Firefox **Nightly** pour Android (même menu), ou `web-ext run -t firefox-android` depuis un ordinateur relié en USB (débogage USB activé).

---

## 5. Premier démarrage : configurer un fournisseur d'IA

**Pendant l'installation**, Firefox indique que l'extension « collecte » des communications personnelles, des informations d'authentification et le contenu des sites web. Cela signifie seulement que ces données peuvent être **envoyées aux services que vous configurerez** (votre fournisseur d'IA, vos serveurs MCP…) : l'extension n'a aucun serveur propre et aucune télémétrie.

À la première installation, une page **Bienvenue** s'ouvre : elle détaille, pour chaque catégorie, ce qui est envoyé, à qui et quand (texte également dans [`PRIVACY.md`](PRIVACY.md)). Son bouton **Configurer un fournisseur** ouvre les **Paramètres**. Pour rouvrir la page : Paramètres → **Général** → « Données transmises et confidentialité ». Pour rouvrir les paramètres : `about:addons` → AI Chat Sidebar → **Options**, ou le bouton ⚙ de la barre latérale.

### 5.1 Ajouter un fournisseur

1. Onglet **Fournisseurs IA** → **Ajouter un fournisseur**.
2. Choisissez un **préréglage** (le nom, le type d'API et l'URL sont remplis) ou **Personnalisé** :

   | Service | Type | URL de base |
   |---|---|---|
   | OpenAI | compatible OpenAI | `https://api.openai.com/v1` |
   | Anthropic | Anthropic | `https://api.anthropic.com` |
   | Mistral | compatible OpenAI | `https://api.mistral.ai/v1` |
   | Groq | compatible OpenAI | `https://api.groq.com/openai/v1` |
   | OpenRouter | compatible OpenAI | `https://openrouter.ai/api/v1` |
   | Albert API (DINUM) | compatible OpenAI | `https://albert.api.etalab.gouv.fr/v1` (clé créée sur le Playground Albert, connexion ProConnect) |
   | MirAI API (ministère de l'Intérieur) | compatible OpenAI | `https://api.mirai.interieur.gouv.fr/v1` (API interne ; URL et jeton à confirmer auprès de votre référent) |
   | Ollama (local) | compatible OpenAI | `http://localhost:11434/v1` |
   | LM Studio (local) | compatible OpenAI | `http://localhost:1234/v1` |

3. Collez votre **token** (clé API). Laissez vide pour Ollama / LM Studio.
4. Cliquez sur **Tester et charger les modèles**.
   - Firefox demande l'**autorisation d'accéder à ce serveur** : acceptez (l'extension ne demande aucun accès réseau à l'installation).
   - La liste des modèles s'affiche ; seuls les modèles de **génération de texte** sont proposés pour discuter (les modèles d'embeddings sont réservés au RAG).
5. Choisissez un **modèle par défaut**, puis **Enregistrer**.

La clé est enregistrée **chiffrée**. Dans la liste des fournisseurs, elle apparaît masquée (`sk-a…1234`) : **Afficher** la montre en clair, **Copier** la copie. Le bouton **Afficher** du formulaire fait de même pendant la saisie.

### 5.1 bis Protéger les clés par un mot de passe principal (recommandé)

Paramètres → **Général** → **Protection des clés API** → saisissez deux fois un mot de passe (8 caractères minimum) → **Protéger par mot de passe**.
- Il est demandé **une fois par session du navigateur** (bandeau 🔒 dans la barre latérale et les paramètres).
- **Changer**, **Verrouiller maintenant** ou **Supprimer le mot de passe** : même section.
- Il protège aussi **vos conversations, vos termes à masquer et votre base documentaire** (chiffrés sur le disque) : tant qu'il n'est pas saisi, l'historique affiche « 🔒 verrouillé ».
- **Mot de passe oublié** : « Mot de passe oublié : effacer les clés » dans le bandeau 🔒 ; la configuration est conservée, mais les clés sont à ressaisir et **les conversations et documents chiffrés avec ce mot de passe sont perdus** (pensez à la sauvegarde chiffrée).

> **Ollama** : si le test renvoie `403`, relancez Ollama avec la variable d'environnement
> `OLLAMA_ORIGINS="moz-extension://*"` (puis redémarrez le service).

### 5.2 Premier message

1. Ouvrez la barre latérale : bouton **AI Chat** de la barre d'outils, ou **Alt + Maj + Y**.
2. Choisissez le **fournisseur** et le **modèle** en haut (↻ recharge la liste depuis l'API ; « Autre modèle… » permet de saisir un nom).
3. Écrivez votre message, **Entrée** pour envoyer (**Maj + Entrée** pour un saut de ligne, **Échap** pour arrêter).

Options : Paramètres → **Général** → **Affichage** → « Titre de l'application » pour personnaliser le nom affiché, et « Fenêtre popup » pour ouvrir le chat en popup plutôt qu'en barre latérale.

---

## 6. Fonctions optionnelles

### Outils MCP

Paramètres → **Outils MCP** → **Ajouter** → URL du serveur (ex. `https://exemple.org/mcp`) + token éventuel → **Tester la connexion** (liste des outils) → **Enregistrer**.
Seuls les serveurs **HTTP(S)** sont pris en charge ; un serveur « stdio » doit être exposé par un pont HTTP.
Chaque exécution d'outil demande votre confirmation (**Autoriser / Toujours autoriser / Refuser**).
Serveur qui demande une **connexion (OAuth)** : dans sa fiche, « Tester la connexion » affiche le service de connexion et le bouton **Se connecter** ; Firefox demande l'accès à ce service, puis la page de connexion s'ouvre. Après accord, la fenêtre se ferme et les outils apparaissent. Si le service refuse l'enregistrement automatique, saisissez l'identifiant client qu'il vous a fourni.
Si le serveur propose des **ressources** (documents, données), le modèle peut les lister et les lire (avec la même confirmation). S'il propose des **prompts**, ouvrez le panneau **Outils** de la barre latérale : cliquez sur un prompt, remplissez ses champs (ceux marqués `*` sont obligatoires) puis **Insérer dans la saisie** ; relisez le texte et envoyez-le.

### Base documentaire (RAG)

Paramètres → **RAG** :
1. *(Optionnel)* **Embeddings** : choisissez un fournisseur et un modèle d'embeddings (recherche hybride plus pertinente). Sans cela, la recherche est lexicale.
2. Créez une **collection**, puis importez des fichiers : **PDF** (page par page), **Word (.docx)**, **OpenDocument (.odt, .odp)**, **PowerPoint (.pptx)**, texte, Markdown, HTML, CSV, JSON, code source, **base ChromaDB** (`chroma.sqlite3`, jusqu'à 500 Mo) ou export JSON/JSONL de Chroma. Tableurs **Excel (.xlsx)** et **OpenDocument (.ods)** : une section par feuille. Livres **EPUB** sans DRM. « Importer un dossier » importe un dossier entier (sous-dossiers compris). Non lus : PDF scannés, PDF protégés par mot de passe, anciens `.doc` / `.ppt` / `.xls` (enregistrez-les en `.docx`, `.odt`, `.xlsx` ou PDF texte).
3. Dans la barre latérale, bouton **Outils** → cochez la collection.
4. Les réponses qui s'appuient sur la base affichent des renvois **[1]**, **[2]** : cliquez dessus pour voir l'extrait, le document, la page et le lien vers la source (liste **Sources** sous la réponse).
5. **Pages capturées** (clic droit → « Ajouter cette page… ») : dans « Gérer les documents », leur date de capture est affichée ; « Mettre à jour » relit une page, « Vérifier les pages capturées » indique celles qui ont changé, puis « Mettre à jour les pages modifiées » (Firefox demande l'accès aux sites concernés).

### Discuter d'une page, menu du clic droit

- **Bouton 📄 « Page »** (barre latérale) : joint le texte de l'onglet ouvert — ou de votre sélection — à la prochaine question. La première fois, Firefox demande l'accès aux sites (vous pouvez refuser : le clic droit fonctionne sans). La puce au-dessus de la saisie indique la taille du texte ; **✕** la retire.
- **Clic droit sur une sélection** : **Expliquer**, **Résumer**, **Traduire en français**, **Reformuler** (la barre latérale s'ouvre et répond), **Ajouter la sélection à la base documentaire**.
- **Clic droit sur une page** : **Discuter de cette page**, **Résumer cette page**, **Ajouter cette page à la base documentaire**.
- Les pages ajoutées vont dans la collection **« Navigation »** (créée et activée au premier ajout ; autre collection : Paramètres → RAG → *Ajouts depuis le navigateur*). Réajouter une page remplace sa version précédente.
- Sur Android, le menu du clic droit n'existe pas pour les extensions.

### Prompts personnels et assistants

- Tapez **/** au début de la saisie : vos prompts s'affichent (↑ ↓ pour choisir, Entrée ou Tab pour insérer, Échap pour fermer). `/traduire Good morning` + Entrée insère directement le prompt avec ce texte. Relisez puis envoyez.
- Variables : `{saisie}` (texte tapé après la commande), `{date}`, `{heure}`, `{page}` et `{sélection}` (la page ou la sélection est jointe, comme avec le bouton « Page »).
- **Paramètres → Prompts et assistants** : créez vos prompts (quatre exemples fournis) et vos **assistants** (prompt système, fournisseur et modèle, collections, recherche web, serveurs MCP). Le sélecteur en haut du chat les active en un clic ; « Par défaut » revient aux réglages généraux.

### Fichiers joints, modification d'une question

- **📎** (à gauche de la saisie) ou **glisser-déposer** sur le chat : jusqu'à 5 fichiers joints à la prochaine question (PDF, Word, OpenDocument, PowerPoint, Excel, EPUB, texte, code). La puce indique la taille ; « Ajouter à la base » l'indexe ; ✕ la retire.
- Survolez une de vos questions : **✏️ Modifier et relancer**. La suite de la conversation est gardée comme version : passez de l'une à l'autre avec **‹ 1/2 ›**.

### Historique, export et sauvegarde

- Bouton **Historique** : la recherche porte sur le contenu des conversations ; l'icône de téléchargement exporte une conversation en Markdown, le menu **Exporter** en **OpenDocument (.odt)** ou **Word (.docx)** ; « Exporter tout » produit un fichier JSON.
- Sous chaque réponse, **Exporter** → .odt ou .docx : la réponse seule, avec ses sources.
- **Durée de conservation** : Paramètres → **Général** → « Conservation des conversations » (illimitée par défaut ; 7, 30, 90, 180 jours ou 1 an). Les conversations plus anciennes sont supprimées à l'ouverture de la barre latérale ; « Appliquer maintenant » le fait tout de suite.
- **Paramètres → Général → Sauvegarde chiffrée complète** : cochez les contenus, choisissez une phrase de passe (12 caractères au moins) et créez le fichier `.aichat-backup`. Sur l'autre poste : choisissez le fichier, saisissez la phrase de passe, « Lire la sauvegarde », vérifiez le résumé puis « Restaurer » (Firefox demande l'accès aux serveurs restaurés). **Sans la phrase de passe, la sauvegarde est irrécupérable.**

### Données sensibles

Termes personnels (noms de clients, projets…) : Paramètres → Général → Données sensibles → « Termes personnels à masquer », un par ligne (motif avancé : `/DOS-\d{6}/`). Cochez « Masquer aussi les résultats d'outils et les extraits documentaires » pour étendre le contrôle.

**Assistant confidentiel** : dans un assistant (Paramètres → Prompts et assistants), cochez « Confidentiel — local uniquement ». Il faut un fournisseur local (ex. Ollama : `http://localhost:11434/v1`) ; avec un fournisseur distant, l'envoi est bloqué.

Avant l'envoi, la question (et la page jointe) est examinée localement. Si des données sensibles sont trouvées, choisissez **Masquer et envoyer**, **Envoyer tel quel** ou **Annuler**. Réglages : Paramètres → Général → Données sensibles (demander / masquer automatiquement / ne pas contrôler ; exemption des fournisseurs locaux).

### Longues conversations

Le compteur à côté de la ligne d'état indique la taille estimée de la conversation et la limite du modèle. Au-delà de 80 %, les premiers échanges sont résumés automatiquement (note « messages résumés » dans la conversation). Si la limite de votre modèle n'est pas reconnue, indiquez-la dans Paramètres → Général → Longues conversations.

### Recherche web

Paramètres → **Général** → **Recherche web** → cochez l'activation, choisissez le moteur (DuckDuckGo sans clé, SearXNG, Brave Search) → **Tester la recherche**. Firefox demande l'accès aux sites.
Raccourci : bouton 🌐 de la barre latérale. La lecture de page (`web_fetch`) demande **toujours** confirmation.

### Indicateur énergie / CO₂

Le cumul (jour, 7 jours, mois, total, par modèle, 30 derniers jours, export CSV) est dans **Paramètres → Énergie**, avec un **budget mensuel** (alertes à 80 % et 100 %, rien n'est bloqué) et la suggestion d'un modèle plus léger pour les questions simples (bouton « Utiliser ce modèle »).

Pour limiter une conversation à certains documents : panneau **Outils** → sous une collection active, « Limiter cette conversation à certains documents… ». Dans les sources d'une réponse, **Voir dans le document** montre le passage cité dans son contexte.


Activé par défaut sous chaque réponse. Paramètres → **Général** → **Énergie et CO₂** :
- **Méthode de calcul** : EcoLogits (par défaut) ou SAEF ;
- **Chiffres du fournisseur** prioritaires quand il en donne (Albert / OpenGateLLM) ;
- **Électricité du centre de données** : automatique ou pays au choix.

### Envoyer une réponse par e-mail

Sous chaque réponse, bouton **E-mail** → renseignez les destinataires (séparés par des virgules), la copie, l'objet (proposé d'après votre question) et le texte → **Ouvrir dans ma messagerie**. Votre messagerie habituelle s'ouvre avec le brouillon : vérifiez-le et cliquez sur **Envoyer**.
- La messagerie utilisée est celle que Firefox associe aux liens e-mail : Paramètres de Firefox → **Général** → **Applications** → type de contenu **mailto** (Thunderbird, Outlook, Gmail, etc.).
- Texte très long : il est copié dans le presse-papiers, collez-le dans le brouillon (Ctrl + V).
- Les derniers destinataires sont proposés la fois suivante.

### Répondre uniquement à partir des documents

Panneau **Outils** de la barre latérale → cochez au moins une collection puis **Répondre uniquement à partir des documents** (ou réglez-le dans un assistant : Paramètres → **Prompts et assistants**).
- Si aucun extrait de vos collections ne partage de mot avec la question, **rien n'est envoyé au modèle** et l'assistant répond qu'il ne trouve pas l'information.
- Sinon, le modèle doit citer `[n]` ; sous la réponse, « ⚠ n phrases sans source » liste les affirmations sans renvoi, à vérifier.
- Limite : une question formulée avec des synonymes absents des documents est refusée ; reformulez avec les termes des documents.

### Prompts à variables

Dans un prompt (Paramètres → **Prompts et assistants**), écrivez par exemple : `Rédige un courrier à {destinataire} sur {objet=les congés}, ton {ton:formel|amical}. Contexte : {contexte+}`. En tapant `/commande` dans le chat, un petit formulaire demande chaque valeur (`=` : valeur par défaut, `:` : liste de choix, `+` : plusieurs lignes), puis le texte est inséré pour relecture. Échap annule.

### Exporter un tableau vers un tableur

Sous chaque tableau d'une réponse : **Tableau → CSV · ODS · XLSX**. Les nombres (« 1 234,56 », « 42 % ») deviennent des nombres dans le tableur ; aucune formule n'est créée. Le CSV utilise le point-virgule et s'ouvre directement dans Excel ou LibreOffice en français.

### Coût en euros

Paramètres → **Fournisseurs IA** → **Modifier** → **Tarifs (€ par million de tokens)** : une ligne par modèle (`*` = tous les modèles), prix en entrée et en sortie d'après la grille du fournisseur. Le coût s'affiche sous chaque réponse (« estimé » si le fournisseur ne renvoie pas le nombre de tokens) et dans Paramètres → **Énergie**, avec un budget mensuel en euros (alertes à 80 % et 100 %, rien n'est bloqué).

### Journal des envois

Paramètres → **Général** → **Journal des envois** : cochez la case pour enregistrer, à chaque question, la date, le fournisseur, le modèle, la taille envoyée, le nombre de données masquées, les outils et sources utilisés, le résultat, l'énergie et le coût — **jamais le texte**. Le journal est chiffré, conservé selon la durée de conservation (400 jours si illimitée) et exportable en CSV. Votre organisation peut le rendre obligatoire.

### Limite de requêtes (HTTP 429)

Paramètres → **Général** : durée d'attente avant de proposer la relance (180 s par défaut) et relance automatique optionnelle.

---

## 7. Mettre à jour

- **Version signée** : installez le nouveau `.xpi` par-dessus l'ancien (même procédure qu'à l'option A). Vos réglages, tokens, conversations et collections sont conservés.
- **Passage à la version 1.8** : à la première ouverture, les conversations et la base documentaire existantes sont chiffrées automatiquement (si un mot de passe principal est défini, après sa saisie). Cela peut prendre quelques secondes pour une grosse base.
- **Version temporaire** : `about:debugging` → **Recharger**, ou rechargez le nouveau fichier.

*Avant une mise à jour importante*, sauvegardez votre configuration : Paramètres → **Général** → **Exporter la configuration** (les tokens ne sont pas inclus par défaut).

---

## 8. Déploiement en organisation

Un administrateur peut imposer certains réglages à tous les postes par les **stratégies d'entreprise de Firefox** — fichier `policies.json`, GPO (Windows), Intune ou profil de configuration (macOS) — sans serveur ni permission supplémentaire. Firefox transmet à l'extension la section `3rdparty` ; l'extension la lit à chaque ouverture et ne l'enregistre jamais.

1. Installez l'extension sur les postes (stratégie `Extensions` → `Install`, ou `ExtensionSettings`).
2. Ajoutez la section suivante, adaptée, au fichier `policies.json` (dossier `distribution` du dossier d'installation de Firefox, ou `/etc/firefox/policies/` sous Linux). Exemple complet : [`firefox/policies.example.json`](firefox/policies.example.json).

```json
{
  "policies": {
    "3rdparty": {
      "Extensions": {
        "hds-support@proton.me": {
          "message": "Charte d'usage de l'IA : https://intranet.exemple.gouv.fr/charte-ia",
          "providers": [{ "id": "albert", "name": "Albert", "type": "openai", "baseUrl": "https://albert.api.etalab.gouv.fr/v1" }],
          "allowedProviderUrls": ["https://albert.api.etalab.gouv.fr/", "http://localhost:11434/"],
          "maxRetentionDays": 90,
          "redactMode": "ask",
          "sendLog": true
        }
      }
    }
  }
}
```

3. Redémarrez Firefox : `about:policies` doit lister la stratégie `3rdparty` sans erreur. Dans l'extension, Paramètres affiche le bandeau « 🏢 Réglages gérés par votre organisation ».

| Clé | Valeur | Effet |
|---|---|---|
| `message` | texte | Affiché en tête du bandeau des Paramètres (charte, contact). |
| `providers` | liste de `{ id, name, type, baseUrl, models, prices }` | Fournisseurs ajoutés d'office ; l'utilisateur saisit seulement sa clé (et ses modèles). Non supprimables, adresse non modifiable. `type` : `openai` (défaut) ou `anthropic`. `prices` : comme les tarifs de l'utilisateur (`[{ "model": "*", "in": 0.15, "out": 0.6 }]`). |
| `allowedProviderUrls` | liste de préfixes d'adresse | Seuls ces fournisseurs sont utilisables ; les autres sont marqués « ⛔ » et l'envoi est refusé. Les fournisseurs de `providers` sont toujours autorisés. |
| `localOnly` | `true` | Confidentiel obligatoire : fournisseurs, serveurs MCP, services documentaires et embeddings à adresse locale uniquement, sans recherche web. |
| `disableWebSearch` | `true` | Recherche web désactivée. |
| `allowedWebEngines` | liste parmi `duckduckgo`, `searxng`, `brave` | Moteurs proposés (liste vide = recherche désactivée). |
| `disableMcp` | `true` | Serveurs MCP désactivés. |
| `allowedMcpUrls` | liste de préfixes | Seuls ces serveurs MCP sont utilisés. |
| `maxRetentionDays` | nombre de jours | Durée de conservation maximale des conversations (« illimitée » n'est plus proposé). |
| `redactMode` | `ask` ou `auto` | Contrôle des données sensibles obligatoire (« ne pas contrôler » n'est plus proposé). |
| `sendLog` | `true` | Journal des envois obligatoire (non effaçable par l'utilisateur ; purgé selon la durée de conservation). |

- Une valeur invalide est ignorée et signalée dans le bandeau ; les autres règles s'appliquent.
- La stratégie l'emporte sur les réglages de l'utilisateur et des assistants, mais ne figure ni dans les exports de configuration ni dans les sauvegardes.
- Retirer la stratégie rend aux utilisateurs leurs propres réglages (les fournisseurs fournis disparaissent ; les clés saisies restent dans le profil jusqu'à leur suppression).
- GPO / Intune : mêmes clés sous `Software\Policies\Mozilla\Firefox\3rdparty\Extensions\hds-support@proton.me`.

---

## 9. Désinstaller

`about:addons` → AI Chat Sidebar → **…** → **Supprimer**.
La désinstallation efface les réglages, tokens, conversations et collections RAG stockés par l'extension.

---

## 10. Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| « Ce module ne peut pas être installé car il n'a pas été vérifié » | fichier non signé dans Firefox standard | utilisez la version signée, ou l'[option B](#option-b--test-temporaire-non-signée-tout-firefox) |
| Le bouton AI Chat n'apparaît pas | bouton non épinglé | icône 🧩 → épingler AI Chat ; sinon **Alt + Maj + Y** |
| `HTTP 401` | token invalide ou expiré | recollez le token, vérifiez ses droits |
| `HTTP 403` avec Ollama / serveur local | origine refusée | `OLLAMA_ORIGINS="moz-extension://*"` puis redémarrer Ollama |
| `HTTP 404` | URL de base incorrecte | vérifiez la fin de l'URL (souvent `/v1`) |
| `HTTP 422 … Model has wrong type` | modèle d'embeddings utilisé pour discuter (ou l'inverse) | choisissez un modèle de génération de texte ; les embeddings se règlent dans l'onglet RAG |
| `HTTP 429` | quota ou débit dépassé | l'extension attend puis propose **Relancer** |
| « Connexion impossible » / accès refusé | autorisation d'accès au serveur non accordée | relancez **Tester et charger les modèles** et acceptez la demande de Firefox |
| Aucun modèle dans la liste | l'API ne publie pas `/models` | « Autre modèle… » dans la barre latérale, saisissez le nom |
| La réponse s'arrête quand je clique ailleurs | mode popup | utilisez la barre latérale pour les réponses longues |
| « E-mail » n'ouvre aucune messagerie | aucune application associée aux liens `mailto` | Paramètres de Firefox → Général → Applications → **mailto** : choisissez votre messagerie |
| Bandeau « 🔒 Clés API verrouillées » | mot de passe principal non saisi depuis le démarrage de Firefox | saisissez-le dans le bandeau |
| « Certaines clés API n'ont pas pu être déchiffrées » | clé de chiffrement du navigateur perdue (données de l'extension effacées) | ressaisissez les clés concernées |
| Signature : « Duplicate add-on ID found » | l'identifiant `gecko.id` appartient déjà à un autre module sur addons.mozilla.org (c'est le cas de l'exemple `@example.com`) | choisissez un identifiant à vous (variable `AMO_ADDON_ID` ou `manifest.json`) et gardez-le ensuite |
| Import Chroma incomplet | base en mode WAL non synchronisée | fermez Chroma avant l'import |
| « Impossible de déchiffrer : phrase de passe incorrecte ou fichier altéré » | mauvaise phrase de passe, fichier tronqué ou modifié | ressaisissez la phrase exacte ; sinon le fichier est inutilisable |
| La réponse échoue : « limite de contexte » | conversation trop longue pour le modèle | nouvelle conversation, ou limite réelle du modèle dans Paramètres → Général → Longues conversations |
| « Authentification requise » sur un serveur MCP | serveur protégé par OAuth | Paramètres → Outils MCP → le serveur → « Tester la connexion » puis « Se connecter » |
| « L'assistant … est confidentiel » | fournisseur distant avec un assistant confidentiel | choisissez un fournisseur local, ou un autre assistant |
| « livre protégé (DRM) » | EPUB avec gestion des droits | utilisez une version sans DRM |
| « Impossible de lire cette page » | page interne de Firefox (`about:`), lecteur PDF intégré, boutique d'extensions, site protégé | copiez le texte dans la saisie, ou enregistrez le PDF et importez-le dans la base documentaire |
| « Accès aux pages refusé » (bouton Page) | autorisation d'accès aux sites refusée | utilisez le clic droit → « Discuter de cette page », ou réessayez et acceptez |
| « PDF sans texte (document scanné ?) » | PDF composé d'images | passez-le dans un logiciel de reconnaissance de caractères (OCR) puis réimportez |
| « ancien format Office … ou document chiffré » | `.doc`, `.ppt`, `.xls` ou fichier protégé | enregistrez-le en `.docx`, `.odt`, `.pptx`, `.xlsx`, `.ods` ou PDF |

Pour les erreurs techniques : `about:debugging` → AI Chat Sidebar → **Examiner** → onglet **Console**.

---

## 11. Données et sécurité

- L'extension **n'a pas de serveur** : vos messages ne partent que vers les URLs que vous configurez (fournisseurs, MCP, RAG distant, moteur de recherche).
- Les **clés API sont chiffrées** dans votre profil Firefox. Pour qu'elles restent illisibles même en cas de copie du profil, définissez un **mot de passe principal** (Paramètres → Général → Protection des clés API) ; il sera demandé une fois par session du navigateur. **S'il est perdu, les clés doivent être ressaisies.** Utilisez des clés révocables, à droits limités.
- **Conversations et base documentaire** : chiffrées avec la même clé (contenu, titres, noms et adresses des documents). Les dates, tailles, embeddings et noms de collections restent en clair.
- Chaque exécution d'outil est soumise à confirmation ; un document ou une page lue peut contenir des instructions malveillantes, vérifiez ce que vous autorisez.
- N'importez que des **fichiers de configuration de confiance**.
- L'indicateur énergie / CO₂ est une **estimation** (ordre de grandeur à un facteur 2 ou 3 près).

---

*Documentation complémentaire : `README.md` (fonctions, architecture, CI/CD, Docker) et dossier `specs/` (spécifications).*
