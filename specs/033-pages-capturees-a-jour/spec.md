# Spécification fonctionnelle : Pages capturées à jour

**Branche** : `033-pages-capturees-a-jour` | **Créée** : 2026-12-12 | **Statut** : Implémentée
**Entrée** : « pages capturées à jour : date de capture, bouton Mettre à jour, détection des pages qui ont changé »

## Scénarios utilisateur et tests
1. Dans la liste des documents d'une collection, chaque page capturée (feature 011) affiche sa date de capture et son adresse.
2. « Mettre à jour » relit la page à son adresse et remplace la version enregistrée ; « inchangée » si le contenu est le même.
3. « Vérifier les pages capturées » contrôle toutes les pages de la collection et indique, pour chacune : inchangée, modifiée (avec une estimation du changement), ou inaccessible ; « Mettre à jour les pages modifiées » les remplace en une fois.
4. L'accès aux sites concernés est demandé au clic (refusable).

### Cas limites
- Pages derrière une connexion : lues sans cookies, elles peuvent être inaccessibles ou différentes → message conseillant de la recapturer par le clic droit depuis la page.
- Extraits sélectionnés (« Extrait · … ») : non mis à jour automatiquement.

## Exigences
- **FR-001** : comparaison tolérante aux différences de mise en page (ressemblance du texte, seuil 85 %).
- **FR-002** : contenu relu traité comme les autres textes de la base (aucun script exécuté).

## Critères de réussite
- **SC-001** : une page modifiée est signalée et mise à jour en 2 clics (test avec serveur simulé).
