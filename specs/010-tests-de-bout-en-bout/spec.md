# Spécification fonctionnelle : Tests de bout en bout avant chaque Release

**Branche** : `010-tests-de-bout-en-bout` | **Créée** : 2026-12-01 | **Statut** : Implémentée
**Entrée** : « inclure des tests end-to-end avec Playwright avant la génération de la release de l'extension »

## Scénarios utilisateur et tests

### User Story 1 — Aucune Release sans parcours vérifiés dans un vrai navigateur (Priorité : P1)
**Scénarios d'acceptation**
1. **Étant donné** un push sur la branche principale, **quand** un test de bout en bout échoue, **alors** aucune Release PR ni Release n'est créée ou mise à jour, et le rapport d'échec (captures, traces) est disponible.
2. **Quand** tous les tests passent, **alors** la gestion des versions s'exécute normalement.

### User Story 2 — Parcours couverts (Priorité : P1)
Dans Chromium et Firefox, sur les vraies pages de l'extension : ajout d'un fournisseur et chargement de ses modèles (modèles d'embeddings exclus) ; clé enregistrée chiffrée, masquée, affichable ; choix du modèle, réponse en flux rendue en Markdown, conservée à la réouverture ; indicateur énergie / CO₂ ; brouillon d'e-mail ; HTML et liens `javascript:` d'une réponse jamais exécutés ; mot de passe principal (verrouillage, envoi bloqué, déverrouillage) ; titre configurable ; pas de débordement horizontal en largeur de barre latérale.

### Cas limites
- Les mécanismes propres aux extensions (invites de permission, barre latérale, signature, Android) ne sont pas couverts : l'API `browser.*` est simulée.

## Exigences
- **FR-001** : la CI MUST exécuter les tests e2e dans Chromium et Firefox et MUST conditionner release-please à leur succès (GitHub) / la release à leur succès (GitLab).
- **FR-002** : les tests MUST utiliser une API LLM simulée locale, sans réseau externe ni secret.
- **FR-003** : les fichiers de test e2e MUST être exclus du paquet de l'extension.

## Critères de réussite
- **SC-001** : 7 parcours verts en local (Chromium) ; exécution complète < 1 min par navigateur.
