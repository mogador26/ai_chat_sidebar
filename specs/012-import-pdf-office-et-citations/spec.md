# Spécification fonctionnelle : Import PDF et Office, citations cliquables

**Branche** : `012-import-pdf-office-et-citations` | **Créée** : 2026-12-08 | **Statut** : Implémentée
**Entrée** : « import PDF et Office (Word, ODT) dans le RAG ; citations cliquables : [1] renvoie vers l'extrait et le document source »

## Scénarios utilisateur et tests

### User Story 1 — Importer des PDF et documents bureautiques (Priorité : P1)
**Scénarios d'acceptation**
1. **Quand** l'utilisateur importe un PDF contenant du texte, **alors** son texte est indexé, avec le numéro de page de chaque passage.
2. **Quand** il importe un document Word (.docx), OpenDocument texte (.odt) ou présentation (.pptx, .odp), **alors** le texte (paragraphes, titres, listes, tableaux, diapositives) est indexé.
3. **Étant donné** un PDF scanné (images sans texte) ou protégé par mot de passe, **alors** un message explicite indique qu'il ne peut pas être lu (pas de reconnaissance de caractères).
4. **Étant donné** un ancien format (.doc, .ppt, .xls) ou un fichier corrompu, **alors** un message demande de l'enregistrer dans un format pris en charge.

### User Story 2 — Citations cliquables (Priorité : P1)
**Scénarios d'acceptation**
1. **Étant donné** une réponse qui s'appuie sur la base documentaire (injection automatique ou recherche par le modèle), **quand** elle contient « [2] », **alors** « [2] » est un bouton.
2. **Quand** l'utilisateur clique dessus, **alors** s'affichent : nom du document, collection, page (si connue), l'extrait utilisé, et un lien vers l'adresse d'origine (page capturée ou URL connue).
3. Sous la réponse, une liste « Sources » repliable récapitule les sources du tour.
4. Les numéros sont uniques sur tout le tour, même si le modèle a fait plusieurs recherches.
5. Les sources sont conservées avec la conversation.
6. Un « [n] » sans source correspondante, ou dans un bloc de code, reste du texte.

## Exigences
- **FR-001** : formats lus : PDF (texte), DOCX, ODT, PPTX, ODP, en plus des formats existants ; taille max inchangée (20 Mo).
- **FR-002** : les passages issus d'un PDF MUST porter leur numéro de page.
- **FR-003** : les citations MUST pointer vers l'extrait réellement transmis au modèle.
- **FR-004** : aucun lien autre que http(s) ne MUST être rendu cliquable dans une source.

## Critères de réussite
- **SC-001** : un PDF de 100 pages s'importe en moins de 30 s sans figer l'interface.
- **SC-002** : 100 % des [n] correspondant à une source du tour sont cliquables (tests).
