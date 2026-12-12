# Plan d'implémentation : Export en document (.odt, .docx)

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/docwriter.js` (nouveau, sans dépendance) : `parseMarkdown` (Markdown simplifié → blocs : titres, paragraphes, listes, citations, tableaux, code, séparateurs ; en ligne : gras, italique, code, liens), `conversationBlocks` / `answerBlocks` (rôles, question affichée, pièces jointes, sources), `toOdt` (content.xml, styles.xml, meta.xml, manifest ; `mimetype` en premier, non compressé), `toDocx` (document.xml, styles.xml, numbering.xml, liens hypertextes par relations), `zip` (méthode stockée, CRC-32, noms UTF-8).
- `sidebar.js` : menu « Exporter » (`<details>`) sous chaque réponse ; dans l'historique, menu par conversation (le bouton Markdown existant est conservé). Téléchargement local par `Blob` + lien `download`.
- Aucune autorisation ni bibliothèque supplémentaire.

## Constitution
I (local, aucun envoi) · III (pas de bibliothèque) · V (menus accessibles au clavier, libellés explicites) — OK.
