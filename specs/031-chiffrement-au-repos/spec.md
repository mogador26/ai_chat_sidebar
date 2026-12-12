# Spécification fonctionnelle : Conversations et base documentaire chiffrées au repos

**Branche** : `031-chiffrement-au-repos` | **Créée** : 2026-12-12 | **Statut** : Implémentée
**Entrée** : « aujourd'hui seules les clés d'API sont chiffrées ; les conversations et la base documentaire le seraient aussi, avec le mot de passe principal »

## Scénarios utilisateur et tests
1. Les conversations (contenu et titres), le texte des documents et extraits de la base documentaire (noms, adresses, texte) et les termes personnels à masquer sont chiffrés sur le disque, avec la même clé que les clés d'API.
2. Sans mot de passe principal, le chiffrement est transparent (clé non extractible du navigateur). **Avec** un mot de passe principal, ces données sont illisibles tant que l'utilisateur n'a pas déverrouillé : l'historique et la base affichent « 🔒 verrouillé — déverrouillez » au lieu de leur contenu.
3. Définir, changer ou retirer le mot de passe principal re-chiffre toutes ces données.
4. Les données existantes (non chiffrées) sont chiffrées automatiquement à la première ouverture après la mise à jour.

### Cas limites
- Les embeddings (vecteurs numériques) et les noms de collections ne sont pas chiffrés (nécessaires à la recherche, peu parlants) : limite documentée.
- Une donnée illisible (clé perdue) est signalée et ignorée, sans bloquer le reste.

## Exigences
- **FR-001** : AES-256-GCM (Web Crypto) ; aucune donnée en clair dans `storage.local` ni dans la base IndexedDB pour les champs listés.
- **FR-002** : les exports (Markdown, JSON, sauvegarde chiffrée) restent possibles une fois déverrouillé.

## Critères de réussite
- **SC-001** : après chiffrement, aucun texte de conversation ni d'extrait n'apparaît en clair dans le stockage (test).
