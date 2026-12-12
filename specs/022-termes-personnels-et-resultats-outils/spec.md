# Spécification fonctionnelle : Termes personnels à masquer et contrôle des résultats d'outils

**Branche** : `022-termes-personnels-et-resultats-outils` | **Créée** : 2026-12-12 | **Statut** : Implémentée
**Entrée** : « liste personnelle de termes à masquer (noms de clients, de projets, numéros de dossiers…), avec option pour contrôler aussi les résultats d'outils et les extraits de la base documentaire »

## Scénarios utilisateur et tests

### User Story 1 — Masquer mes termes métier (P1)
1. **Étant donné** une liste de termes saisie dans les paramètres (un par ligne, ex. « Société Dupont », « Projet Hermès », motif `DOS-\d{6}`), **quand** une question en contient, **alors** le bandeau de la feature 014 les signale (« 2 termes personnels ») et le masquage les remplace par `[TERME 1]`, `[TERME 2]`…
2. La détection ignore la casse et les accents, et ne prend que des mots entiers (« Hermès » ne masque pas « Hermésien »).
3. Les valeurs d'origine sont réaffichées dans les réponses, comme pour les autres marqueurs.

### User Story 2 — Contrôler aussi ce que les outils renvoient (P2)
1. **Étant donné** l'option « Masquer aussi les résultats d'outils et les extraits documentaires » activée, **quand** un outil (MCP, web, RAG distant) ou la recherche documentaire renvoie du texte, **alors** les données sensibles et termes personnels y sont masqués automatiquement avant d'être transmis au modèle ; une notice indique le nombre de valeurs masquées.
2. Le résultat affiché dans la carte de l'outil reste l'original (local).

### Cas limites
- Motif invalide : signalé à l'enregistrement, ignoré.
- Terme de moins de 3 caractères : refusé (trop de faux positifs).

## Exigences
- **FR-001** : liste stockée localement, exportée avec la configuration et la sauvegarde chiffrée.
- **FR-002** : motifs avancés au format `/…/` (expression régulière, insensible à la casse), limités à 200 caractères.
- **FR-003** : le contrôle des résultats d'outils est désactivé par défaut et sans question (masquage automatique).

## Critères de réussite
- **SC-001** : aucun terme listé n'atteint le fournisseur, ni dans la question, ni (option active) dans un résultat d'outil (tests).
