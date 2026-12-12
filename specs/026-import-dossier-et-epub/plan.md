# Plan d'implémentation : Import d'un dossier et des livres EPUB

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/docextract.js` : EPUB = ZIP lu par le lecteur existant ; `META-INF/encryption.xml` ou `rights.xml` → « livre protégé (DRM) » ; `container.xml` → OPF ; ordre de lecture du `spine` (la table des matières `nav` est écartée), chemins résolus par rapport à l'OPF ; `xhtmlToText` (un bloc par ligne, titres `## `, `script`/`style`/`nav` ignorés ; XHTML analysé comme document inerte, repli HTML) ; titre du livre en tête, titre de chapitre tiré de `<title>` à défaut de titre dans la page ; note « N chapitre(s) ».
- `lib/fileread.js` (nouveau, partagé avec la feature 024) : `readFileText`, `htmlToText`, chargeur pdf.js, `selectFolderFiles` (chemin relatif sans le dossier racine, cachés / `node_modules` / `__pycache__` / `__MACOSX` / formats non lus écartés et comptés, plafonds 2 000 fichiers et 500 Mo).
- `options.js` : sélecteur de dossier (`webkitdirectory`), récapitulatif importés / ignorés ; la lecture des fichiers passe par `lib/fileread.js` (code déplacé, comportement inchangé).

## Constitution
I–VI OK (aucune bibliothèque, aucune permission ; aucun script de page exécuté).
