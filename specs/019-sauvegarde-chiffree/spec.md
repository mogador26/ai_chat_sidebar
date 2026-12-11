# Spécification fonctionnelle : Sauvegarde et restauration chiffrées

**Branche** : `019-sauvegarde-chiffree` | **Créée** : 2026-12-11 | **Statut** : Implémentée
**Entrée** : « sauvegarde et restauration chiffrées de la configuration et des collections dans un fichier, pour changer de poste ou de profil Firefox ; les clés restent chiffrées »

## Scénarios utilisateur et tests

### User Story 1 — Sauvegarder (P1)
1. Dans Paramètres → Général, l'utilisateur choisit ce qu'il sauvegarde (configuration avec clés d'API, prompts et assistants, conversations, collections documentaires avec embeddings, bilan énergie) et saisit une **phrase de passe** (12 caractères minimum, confirmée).
2. Un fichier `.aichat-backup` est téléchargé : contenu compressé puis chiffré (AES-256-GCM, clé dérivée de la phrase de passe par PBKDF2-SHA-256, 600 000 itérations, sel aléatoire). Rien n'est lisible sans la phrase de passe.

### User Story 2 — Restaurer (P1)
1. Sur un autre poste, l'utilisateur choisit le fichier et saisit la phrase de passe ; un résumé (nombre de fournisseurs, conversations, collections, date) s'affiche avant confirmation.
2. La restauration fusionne : éléments de même identifiant remplacés, autres ajoutés ; les clés d'API sont re-chiffrées avec la protection du poste cible.
3. Mauvaise phrase de passe ou fichier altéré : message clair, rien n'est modifié.

### Cas limites
- Les autorisations « toujours autoriser » et la désactivation des confirmations d'outils ne sont jamais restaurées (comme l'import de configuration).
- Clés verrouillées (mot de passe principal) : il faut déverrouiller avant de sauvegarder ou restaurer.

## Exigences
- **FR-001** : chiffrement authentifié de bout en bout du fichier ; aucun envoi réseau.
- **FR-002** : format versionné (`AICHATBK` + version) ; restauration refusée pour une version inconnue.

## Critères de réussite
- **SC-001** : aller-retour complet (sauvegarde → base vide → restauration) identique (test).
