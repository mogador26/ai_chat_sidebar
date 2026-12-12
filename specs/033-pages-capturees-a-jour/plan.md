# Plan d'implémentation : Pages capturées à jour

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/pagerefresh.js` (nouveau) : `similarity` (indice de Jaccard sur les suites de 3 mots, insensible à la casse et à la mise en page), `isRefreshable` (source « page » + adresse http(s) ; extraits sélectionnés exclus), `storedText` (extraits recousus sans chevauchement), `checkPage` (relecture par `webFetch` : sans cookies, adresses privées refusées, aucun script exécuté → `same` / `changed` / `error`, seuil 0,85), `replacePage` (`addDocument` avec `replaceUrl` : même nom, même adresse, nouvelle date de capture, embeddings recalculés).
- Date de capture : `addedAt` du document (déjà enregistrée).
- `options.js`, panneau « Documents » : adresse et « capturée le … » sous chaque page, « Mettre à jour » par page, « Vérifier les pages capturées » (accès aux sites demandé dans le clic), état par ligne, bilan `role=status`, « Mettre à jour les pages modifiées ».

## Constitution
I (lecture sans cookies, accès demandé au clic) · II (contenu relu = donnée, extraction inerte) · V (statuts textuels, `role=status`) — OK.

## Limites connues
- La première vérification après une capture par clic droit peut signaler une page « modifiée » si l'extraction diffère (page lue par le navigateur vs. contenu principal relu) ; après une mise à jour, les comparaisons portent sur la même extraction.
- Pages d'intranet (adresses privées) : refusées par la protection réseau de la lecture web → « inaccessible », à recapturer par le clic droit.
