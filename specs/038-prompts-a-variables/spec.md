# Spécification fonctionnelle : Prompts à variables

**Branche** : `038-prompts-a-variables` | **Créée** : 2026-12-26 | **Statut** : Implémentée
**Entrée** : « un modèle comme « Courrier à {destinataire} sur {objet} » ouvre un petit formulaire accessible avant l'envoi. »

## Scénarios utilisateur et tests
1. Dans un prompt (commandes « / », feature 016), toute variable autre que les variables prédéfinies (`{date}`, `{heure}`, `{saisie}`, `{page}`, `{sélection}`) devient un champ : `{destinataire}` ; valeur par défaut `{ton=courtois}` ; liste de choix `{ton:formel|amical|neutre}` ; zone multiligne `{contexte+}`.
2. **Quand** le prompt est choisi, **alors** un formulaire s'ouvre au-dessus de la saisie (un champ par variable, dans l'ordre, le premier ayant le focus) ; « Insérer » remplace les variables et place le texte dans la saisie pour relecture (rien n'est envoyé) ; Échap ou « Annuler » ferme le formulaire.
3. Une variable répétée n'est demandée qu'une fois. Les accolades qui ne forment pas une variable (JSON, code) sont laissées telles quelles.
4. L'éditeur de prompts (Paramètres → Assistants) explique la syntaxe et liste les variables détectées.

## Exigences
- **FR-001** : formulaire accessible (étiquettes, ordre de tabulation, Entrée valide, Échap annule, focus rendu à la saisie).
- **FR-002** : valeurs saisies non mémorisées.
