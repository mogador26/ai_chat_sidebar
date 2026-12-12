# Spécification fonctionnelle : Fichiers joints dans le chat

**Branche** : `024-fichiers-joints` | **Créée** : 2026-12-12 | **Statut** : Implémentée
**Entrée** : « glisser un PDF, un document Word ou un tableur dans la conversation pour poser une question dessus, sans l'ajouter à la base documentaire »

## Scénarios utilisateur et tests
1. **Quand** l'utilisateur glisse un ou plusieurs fichiers sur le chat, ou clique sur 📎, **alors** chaque fichier lisible devient une puce au-dessus de la saisie (nom, taille en caractères, troncature signalée), retirable.
2. À l'envoi, le texte des fichiers accompagne la question, délimité et signalé au modèle comme donnée non fiable (comme le contexte de page) ; la bulle montre la question et la liste des fichiers.
3. Formats : ceux de la base documentaire (PDF, DOCX, ODT, PPTX, ODP, XLSX, ODS, EPUB, texte, Markdown, CSV, JSON, HTML, code). Format non lu : message explicite, puce non créée.
4. Le masquage des données sensibles (014/022) s'applique au texte des fichiers.
5. Un bouton « Ajouter à la base » sur la puce permet de l'indexer quand même.

### Cas limites
- 5 fichiers au plus, 20 Mo par fichier ; texte total plafonné (≈ 24 000 caractères par fichier, 60 000 au total) avec troncature signalée.
- Les fichiers eux-mêmes ne sont pas conservés : seul le texte effectivement envoyé reste dans la conversation locale (pour pouvoir relancer), comme pour le contexte de page ; la bulle n'affiche que les noms et tailles.

## Exigences
- **FR-001** : lecture locale ; aucune autorisation supplémentaire.
- **FR-002** : accessible au clavier (bouton 📎, puces avec boutons nommés).

## Critères de réussite
- **SC-001** : poser une question sur un PDF en 2 gestes (glisser, envoyer).
