# Spécification fonctionnelle : Discuter avec la page, menu clic droit, capture vers la base documentaire

**Branche** : `011-contexte-de-page-et-menu` | **Créée** : 2026-12-08 | **Statut** : Implémentée
**Entrée** : « discuter avec la page ouverte et menu clic droit sur une sélection (expliquer, résumer, traduire, reformuler) ; ajouter la page ou la sélection à une collection RAG en un clic »

## Scénarios utilisateur et tests

### User Story 1 — Discuter de la page ouverte (Priorité : P1)
L'utilisateur joint le contenu de la page qu'il consulte à sa question.

**Test indépendant** : ouvrir une page, joindre la page, poser « Résume en 3 points » ; le modèle reçoit le texte de la page et la question.

**Scénarios d'acceptation**
1. **Étant donné** une page web ouverte, **quand** l'utilisateur clique sur « Page » dans le chat, **alors** une étiquette « 📄 titre de la page » apparaît au-dessus de la zone de saisie, avec la taille du texte et un bouton pour la retirer.
2. **Quand** il envoie sa question, **alors** le modèle reçoit la question précédée du texte de la page (titre, adresse) ; la bulle affichée ne montre que la question et l'étiquette.
3. **Étant donné** une sélection dans la page, **alors** c'est la sélection qui est jointe, pas la page entière.
4. **Étant donné** une page très longue, **alors** le texte est tronqué à une taille maximale et l'étiquette le signale.
5. **Étant donné** une page dont le contenu n'est pas lisible (page interne du navigateur, PDF, accès refusé), **alors** un message explique pourquoi et propose le menu clic droit.
6. Le contenu de la page est traité comme une donnée non fiable (consignes qu'il contient ignorées).

### User Story 2 — Menu clic droit (Priorité : P1)
**Scénarios d'acceptation**
1. **Quand** l'utilisateur sélectionne du texte et fait un clic droit, **alors** un menu propose « Expliquer », « Résumer », « Traduire en français », « Reformuler » et « Ajouter à la base documentaire ».
2. **Quand** il choisit l'une des quatre premières actions, **alors** le chat s'ouvre et la demande part aussitôt avec la sélection jointe.
3. **Quand** il fait un clic droit sur une page sans sélection, **alors** le menu propose « Discuter de cette page », « Résumer cette page » et « Ajouter cette page à la base documentaire ».
4. Aucune autorisation d'accès aux sites n'est demandée pour ces actions (accès limité à l'onglet sur lequel l'utilisateur a agi).

### User Story 3 — Constituer sa base documentaire en naviguant (Priorité : P2)
**Scénarios d'acceptation**
1. **Quand** l'utilisateur choisit « Ajouter … à la base documentaire », **alors** le texte est indexé dans la collection de capture (par défaut « Navigation », créée au besoin), avec le titre et l'adresse de la page, et une confirmation s'affiche.
2. La collection de capture se choisit dans les paramètres ; l'étiquette de page du chat propose aussi « Ajouter à la base ».
3. Une page déjà capturée (même adresse) est remplacée, pas dupliquée.

### Cas limites
- Chat ouvert dans un onglet : le bouton « Page » est masqué (la page active serait le chat).
- Barre latérale fermée : une action du menu l'ouvre ; le chat traite l'action à son ouverture.
- Mot de passe principal verrouillé : l'action attend le déverrouillage (bandeau habituel).

## Exigences
- **FR-001** : l'utilisateur MUST pouvoir joindre la page active ou sa sélection à une question.
- **FR-002** : le menu contextuel MUST proposer les actions de sélection et de page décrites ci-dessus.
- **FR-003** : l'accès au contenu d'une page MUST se limiter à une action explicite de l'utilisateur ; depuis la barre latérale, l'accès aux sites est demandé une fois, refusable (le menu clic droit reste utilisable).
- **FR-004** : le texte joint MUST être plafonné et délimité comme donnée non fiable.
- **FR-005** : la capture MUST conserver titre et adresse (utilisés par les citations, feature 012) et remplacer une capture de même adresse.

## Critères de réussite
- **SC-001** : résumé d'une sélection en 2 clics (clic droit, « Résumer »).
- **SC-002** : une page ajoutée à la base est retrouvée par une question sur son contenu.
