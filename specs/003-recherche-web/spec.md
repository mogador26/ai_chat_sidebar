# Spécification fonctionnelle : Recherche web par le modèle

**Branche** : `003-recherche-web` | **Créée** : 2026-10-27 | **Statut** : Implémentée (rétro-spécification)
**Dépend de** : 001, 002 (registre d'outils, confirmation)
**Entrée** : « permettre la recherche LLM et internet »

## Scénarios utilisateur et tests *(obligatoire)*

### User Story 1 — Activer la recherche web (Priorité : P1)
L'utilisateur active la recherche web d'un clic (🌐) ou dans les paramètres, après avoir accordé l'accès demandé par Firefox.

**Test indépendant** : cliquer sur 🌐 → l'outil `web_search` apparaît dans le registre ; recliquer → il disparaît.

**Scénarios d'acceptation**
1. **Étant donné** la recherche désactivée, **quand** il clique sur 🌐, **alors** Firefox demande l'accès aux sites, puis le bouton passe à l'état actif et les outils sont activés.
2. **Quand** il refuse l'autorisation, **alors** la recherche reste désactivée avec un message.
3. **Quand** il active la recherche alors que les outils sont globalement coupés, **alors** ils sont réactivés.

### User Story 2 — Le modèle cherche et cite ses sources (Priorité : P1)
Pour une question sur un fait récent, le modèle appelle `web_search`, puis répond en citant les URLs.

**Scénarios d'acceptation**
1. **Quand** le modèle appelle `web_search`, **alors** la requête est visible dans la carte d'outil et soumise à confirmation.
2. **Quand** l'utilisateur autorise, **alors** le modèle reçoit une liste numérotée « titre / URL / extrait ».
3. **Étant donné** la recherche activée, **alors** le prompt système donne la date du jour et demande de citer les URLs.

### User Story 3 — Lire une page (Priorité : P2)
Le modèle lit une page trouvée via `web_fetch` pour répondre en détail.

**Scénarios d'acceptation**
1. **Quand** il appelle `web_fetch` avec une URL `https`, **alors** le texte principal de la page (titre, contenu sans menus ni scripts) est renvoyé, tronqué à la limite configurée.
2. **Étant donné** une URL locale/privée (`localhost`, `192.168.x.x`, `.local`, `169.254.x.x`…) ou une redirection vers l'une d'elles, **alors** la lecture est refusée.
3. **Étant donné** un PDF, une image ou un fichier binaire, **alors** un message indique le type non pris en charge.
4. **Étant donné** « lecture des pages » désactivée, **alors** seul `web_search` est proposé.

### User Story 4 — Choisir le moteur (Priorité : P2)
DuckDuckGo (sans clé), SearXNG (instance au choix) ou Brave Search (clé API), avec test de la configuration.

**Scénarios d'acceptation**
1. **Quand** l'utilisateur clique « Tester la recherche », **alors** il voit le nombre de résultats et le premier, ou une erreur actionnable.
2. **Étant donné** SearXNG sans format JSON, **alors** l'erreur 403 explique comment l'activer.
3. **Étant donné** Brave sans clé, **alors** « Clé API non configurée ».

### Cas limites
- DuckDuckGo demande une vérification (trop de requêtes) : message dédié.
- Délais dépassés : recherche 20 s, page 25 s.
- Pages très volumineuses : lecture plafonnée à 2 Mo avant extraction.
- Page contenant des instructions pour le modèle : traitée comme donnée non fiable ; l'URL demandée est visible avant exécution.

## Exigences *(obligatoire)*

### Exigences fonctionnelles
- **FR-001** : Le système MUST exposer `web_search` (et `web_fetch` si autorisé) uniquement lorsque la recherche web est activée.
- **FR-002** : Les moteurs DuckDuckGo, SearXNG et Brave Search MUST être supportés, avec 1 à 10 résultats configurables.
- **FR-003** : Chaque appel MUST suivre la politique de confirmation des outils (clés `web:search`, `web:fetch`).
- **FR-004** : Le système MUST demander l'autorisation d'accès : « tous les sites » si `web_fetch` est actif, sinon l'origine du moteur seulement.
- **FR-005** : `web_fetch` MUST refuser les hôtes locaux/privés, les schémas non `http(s)` et les redirections vers des hôtes privés.
- **FR-006** : Les requêtes MUST être envoyées sans cookies (`credentials: omit`).
- **FR-007** : La clé de recherche MUST être exclue de l'export par défaut et conservée à l'import.
- **FR-008** : Un bouton 🌐 de la barre latérale MUST basculer l'état, avec indicateur visuel.
- **FR-009** : Les erreurs MUST être actionnables (autorisation manquante, moteur indisponible, configuration absente).

### Entités clés
Réglages web (`webSearchEnabled`, `webEngine`, `webSearchUrl`, `webSearchToken`, `webMaxResults`, `webFetchEnabled`), Résultat de recherche `{title,url,snippet}`, Page `{title,url,text}`.

## Critères de réussite *(obligatoire)*
- **SC-001** : De l'activation à une première réponse sourcée, moins de 1 minute avec DuckDuckGo.
- **SC-002** : 100 % des URLs privées de la liste de test sont refusées.
- **SC-003** : Aucune requête web n'est émise sans confirmation, sauf « toujours autoriser » explicite.
- **SC-004** : Le moteur DuckDuckGo, SearXNG et Brave passent les tests simulés d'analyse des résultats.
