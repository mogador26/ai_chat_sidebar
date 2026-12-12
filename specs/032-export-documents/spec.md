# Spécification fonctionnelle : Export d'une réponse ou d'une conversation en document (.odt, .docx)

**Branche** : `032-export-documents` | **Créée** : 2026-12-12 | **Statut** : Implémentée
**Entrée** : « une réponse ou une conversation exportée en .odt ou .docx pour une note ou un courrier, sans bibliothèque »

## Scénarios utilisateur et tests
1. Sous chaque réponse, « Exporter » propose **OpenDocument (.odt)** et **Word (.docx)** ; dans l'historique, chaque conversation propose Markdown, .odt et .docx.
2. Le document reprend la mise en forme : titres, paragraphes, gras, italique, code, listes à puces et numérotées, citations, tableaux, liens (texte et adresse) ; une conversation montre « Vous » / « Assistant » et les sources citées.
3. Le fichier s'ouvre dans LibreOffice et Microsoft Word ; il est téléchargé localement, sans envoi réseau.

### Cas limites
- Valeurs masquées à l'envoi (014/022) : le document local contient les valeurs d'origine.
- Formules, images et HTML brut : rendus en texte.

## Exigences
- **FR-001** : production sans bibliothèque (fichier ZIP + XML), sans autorisation supplémentaire.
- **FR-002** : nom de fichier dérivé du titre de la conversation.

## Critères de réussite
- **SC-001** : un fichier produit est relu à l'identique (texte) par l'extracteur de documents de l'extension et converti sans erreur par LibreOffice (test).
