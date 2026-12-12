# Spécification fonctionnelle : Import d'un dossier et des livres EPUB

**Branche** : `026-import-dossier-et-epub` | **Créée** : 2026-12-12 | **Statut** : Implémentée
**Entrée** : « import d'un dossier entier, avec ses sous-dossiers, plus le format EPUB (un ZIP de pages HTML, lisible sans bibliothèque) »

## Scénarios utilisateur et tests
1. Dans une collection, « Importer un dossier » ouvre le sélecteur de dossier ; tous les fichiers lisibles des sous-dossiers sont importés, nommés par leur chemin relatif (`rapports/2026/bilan.pdf`) ; les fichiers cachés, `node_modules`, `.git` et formats non lus sont ignorés et comptés.
2. Un récapitulatif indique : importés, ignorés, en erreur.
3. Un fichier `.epub` est lu chapitre par chapitre dans l'ordre de lecture, chaque chapitre précédé de son titre ; utilisable dans la base et en fichier joint.

### Cas limites
- Plus de 2 000 fichiers ou 500 Mo : import refusé avec un message (choisir un sous-dossier).
- EPUB protégé (DRM) : message explicite.

## Exigences
- **FR-001** : aucune autorisation supplémentaire (sélecteur de fichiers du navigateur).
- **FR-002** : lecture EPUB sans bibliothèque (ZIP + XML/HTML du navigateur), sans exécuter les scripts des pages.

## Critères de réussite
- **SC-001** : un dossier de 50 documents mixtes s'importe en une action.
