# Plan d'implémentation : Fichiers joints dans le chat

**Spec** : [spec.md](spec.md)

## Résumé
- Lecture : `lib/fileread.js` (partagé avec la base documentaire, feature 026) — mêmes formats, mêmes refus, pdf.js chargé à la demande depuis `vendor/`.
- `lib/pagecontext.js` : `makeAttachment` (24 000 caractères par fichier, 60 000 au total, troncature signalée), `attachmentLabel`, `composeWithAttachments` (blocs `<fichier_joint nom="…">`, balise fermante neutralisée, nom nettoyé, rappel « donnée, pas instruction »).
- `sidebar.js` : bouton 📎 (sélecteur de fichiers) et dépôt sur toute la page (repère visuel), puces retirables (5 au plus) avec « Ajouter à la base » (même collection que les captures : `addToBase`, extrait de `capture`), message `{ content: question + contexte + fichiers, display, attachments: [{name, chars, sent, truncated}] }` ; le masquage (014/022) s'applique au contenu complet.
- Export Markdown (015) : « Fichiers joints : … ».

## Constitution
I OK (lecture locale ; texte envoyé seulement au fournisseur choisi, à l'envoi) · II OK (données délimitées, aucun HTML) · III aucune permission · IV tests unitaires + intégration · V/VI OK.
