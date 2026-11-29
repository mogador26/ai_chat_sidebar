# Spécification : Gestion des versions avec release-please

**Branche** : `009-release-please` | **Créée** : 2026-11-29 | **Statut** : Implémentée (non exécutée sur GitHub)

- **FR-001** : à chaque push sur `main`, release-please (googleapis/release-please-action@v4, type `node`) MUST tenir à jour une Release PR (version semver d'après les commits conventionnels, `CHANGELOG.md`, `package.json`, `manifest.json` via `extra-files`).
- **FR-002** : à la fusion, le tag `vX.Y.Z` et la Release GitHub MUST être créés ; le job `publish` MUST construire le plugin avec la version du tag (`manifest.json`), refuser une version invalide pour Firefox (1 à 4 nombres), signer si les secrets AMO existent, et attacher `.zip`, `.xpi`, `-signed.xpi` et leurs copies à nom stable.
- **FR-003** : les fichiers de gestion de version (`release-please-config.json`, `.release-please-manifest.json`, `CHANGELOG.md`) MUST être exclus du paquet.
- **Prérequis** : autoriser GitHub Actions à créer des pull requests ; jeton `RELEASE_PLEASE_TOKEN` facultatif pour que la Release PR déclenche la CI.
