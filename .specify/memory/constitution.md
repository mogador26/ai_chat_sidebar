# Constitution — AI Chat Sidebar

## Principes fondamentaux

### I. Données locales, aucun serveur propre (NON NÉGOCIABLE)
L'extension n'a pas de backend et n'émet aucune télémétrie. Messages, extraits RAG, pages et résultats d'outils ne quittent le navigateur que vers les URLs que l'utilisateur a configurées (fournisseurs, MCP, RAG distant, moteur de recherche) ou qu'il a approuvées (lecture d'une page web). Tout nouvel envoi de données vers un tiers exige une mention explicite dans l'interface et dans le README ; toute catégorie déclarée à Firefox (`data_collection_permissions`) est expliquée sur la page d'accueil et dans `PRIVACY.md` (feature 034, vérifié par test). Un assistant « confidentiel » garantit qu'aucune requête (question, résumé, embeddings, outils) ne part vers une adresse non locale (feature 023). Minimisation : l'utilisateur peut fixer une durée de conservation des conversations (feature 030) ; les exports de documents (.odt, .docx) et de tableaux (CSV, .ods, .xlsx) sont produits localement (features 032, 039). Le journal des envois (feature 037) ne contient que des métadonnées, jamais de contenu. Une stratégie d'organisation (stratégies d'entreprise de Firefox, `storage.managed`, feature 035) peut restreindre les réglages, jamais les élargir au-delà de ces principes ; elle n'est jamais enregistrée ni exportée.

### II. Sécurité par défaut
- Aucune insertion de HTML dynamique (`innerHTML`, `eval`, `Function`) : le DOM se construit par `createElement`/`textContent`. Les liens sont limités à `http(s)` et `mailto`, les images distantes ne sont jamais chargées.
- Toute exécution d'outil demande confirmation par défaut (autoriser / toujours autoriser / refuser). Les résultats d'outils et les documents sont traités comme des **données non fiables** (prompt injection) ; le prompt système le rappelle au modèle.
- Les secrets (tokens, clés API) ne sont jamais journalisés ni inclus dans les exports par défaut ; l'import conserve les secrets locaux ; les autorisations « toujours » ne s'importent pas.
- Les accès aux adresses locales/privées par les outils pilotés par le modèle sont refusés.
- Les données personnelles détectables (e-mail, téléphone, IBAN, NIR, carte, clés d'API, IP) sont signalées **avant** tout envoi à un fournisseur, et l'utilisateur peut les masquer (feature 014). Les sauvegardes contenant des secrets sont chiffrées par une phrase de passe (feature 019). Une liste de termes personnels complète la détection ; le masquage peut s'étendre aux résultats d'outils et extraits documentaires (feature 022).
- Les données au repos sont chiffrées avec la clé des clés d'API (feature 031) : contenu et titres des conversations, termes à masquer, noms, adresses et textes de la base documentaire. Restent en clair, par nécessité : dates, tailles, embeddings, noms de collections. Toute nouvelle donnée personnelle stockée est chiffrée de la même façon ou l'exception est justifiée dans `plan.md` (le journal des envois, feature 037, est chiffré).
- Les connexions OAuth (serveurs MCP, feature 028) utilisent PKCE (S256), la vérification du `state` et HTTPS (sauf adresse locale) ; les jetons sont chiffrés comme les clés d'API et ne figurent jamais dans un export en clair.

### III. Permissions minimales
Aucun accès réseau à l'installation. Les permissions d'hôte sont **optionnelles** et demandées par origine, au moment où l'utilisateur configure ou active la fonction (appel `permissions.request` synchrone dans le gestionnaire de clic). Toute nouvelle permission du manifeste est justifiée dans la spec concernée. Permissions obligatoires actuelles, toutes sans avertissement à l'installation : `storage`, `unlimitedStorage`, `menus`, `activeTab`, `scripting`, `identity` (fenêtre de connexion OAuth, que Firefox ne permet pas de déclarer facultative — feature 028).

### IV. Test d'abord, contre des serveurs simulés
Chaque fonction est vérifiée par des tests `node:test` qui exécutent le vrai code (pages jsdom + faux serveurs HTTP OpenAI/Anthropic/MCP/RAG/embeddings, `fake-indexeddb`). Un bug corrigé reçoit un test de non-régression. Avant toute livraison doivent passer : `npm test`, `npm run test:e2e` (Playwright, dont l'audit d'accessibilité), `npm run test:firefox` (extension installée dans un vrai Firefox) et `npm run lint` (web-ext). Les comportements qu'aucun outil ne pilote (vraie barre latérale, menu du clic droit, affichage des invites, lecteur d'écran, Android) figurent dans la vérification manuelle d'`AGENTS.md` et sont marqués « non vérifiés automatiquement » dans `tasks.md`.

### V. Simplicité technique
Manifest V3, modules ES natifs, aucune étape de build : le dossier est directement chargeable. Pas de bibliothèque d'exécution, **sauf** copie conforme, épinglée et vérifiée par un test (somme de contrôle) d'une bibliothèque reconnue, placée dans `vendor/` avec sa licence, quand la réécrire serait déraisonnable (ex. pdf.js, feature 012). Les dépendances de développement sont limitées à l'outillage de test. Toute complexité ajoutée (nouveau format, nouveau transport) doit être justifiée dans `plan.md`.

### VI. Interface en français, accessible, erreurs actionnables
Textes d'interface en français. Interface conforme WCAG 2.1 niveau AA : utilisable entièrement au clavier, noms accessibles, contrastes suffisants, pas de lecture jeton par jeton par les lecteurs d'écran ; toute nouvelle vue est ajoutée à l'audit automatique (`e2e/a11y.spec.mjs`, feature 021). Les erreurs réseau/API disent quoi vérifier (token, URL, CORS/`OLLAMA_ORIGINS`, autorisation d'accès) plutôt que d'exposer une exception brute.

## Contraintes techniques
- Firefox ≥ 140 (bureau), vérifié avec l'extension installée dans un vrai Firefox (feature 013) ; Android : mode dégradé (chat ouvert dans un onglet, pas de menu contextuel), vérification manuelle uniquement.
- CSP `script-src 'self'` ; pas de script distant.
- Stockage : `storage.local` (configuration, conversations), IndexedDB (RAG). Clés API, conversations et base documentaire chiffrées (AES-256-GCM) : clé locale non extractible par défaut, mot de passe principal optionnel (features 007, 031).

## Processus de développement
Spec-Driven Development selon [GitHub Spec Kit](https://github.com/github/spec-kit), indépendant de l'outil ou de l'agent utilisé : phases Constitution → Specify → Clarify → Plan → (Checklist) → Tasks → Analyze → Implement → Converge, décrites dans [`AGENTS.md`](../../AGENTS.md) §4. Modèles : `.specify/templates/` ; création d'une feature : `.specify/scripts/bash/create-new-feature.sh`. `spec.md` décrit le quoi/pourquoi sans technologie, `plan.md` le comment (avec vérification de cette constitution), `tasks.md` des étapes testables (test avant implémentation). Les features 001 à 009 sont des rétro-spécifications de l'existant ; toute évolution passe d'abord par la spec. Commits au format Conventional Commits (versions calculées par release-please).

## Gouvernance
Cette constitution prévaut sur les autres pratiques. Un écart doit être consigné dans la section « Suivi de complexité » du `plan.md` concerné. Amendement : modifier ce fichier, incrémenter la version, noter la date.

**Version** : 1.6.0 | **Ratifiée** : 2026-10-27 | **Dernière modification** : 2026-12-26 (I : stratégie d'organisation, journal des envois sans contenu, exports de tableaux locaux ; II : journal chiffré)
