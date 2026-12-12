# Spécification fonctionnelle : Modifier une question et relancer (versions)

**Branche** : `025-modifier-et-relancer` | **Créée** : 2026-12-12 | **Statut** : Implémentée
**Entrée** : « modifier une question et relancer : la conversation repart de ce point ; l'ancienne branche reste consultable »

## Scénarios utilisateur et tests
1. Chaque question affiche un bouton « Modifier » (hors génération en cours). **Quand** l'utilisateur modifie le texte et valide, **alors** la suite de la conversation est mise de côté comme « version », la question modifiée est envoyée et la conversation repart de là.
2. Sous une question qui a plusieurs versions, un sélecteur « ‹ 2/3 › » permet de passer d'une version à l'autre (au clavier aussi) ; chaque version garde ses réponses, outils, sources et ses propres versions plus loin.
3. Les versions sont enregistrées avec la conversation, exportées en JSON et dans la sauvegarde ; l'export Markdown ne montre que la version courante.

### Cas limites
- Modifier une question dont la page jointe ou les fichiers joints ne sont plus disponibles : le texte d'origine envoyé (avec contexte) est réutilisé tel quel, seule la question change.
- Un résumé de longue conversation (017) postérieur au point modifié est abandonné.

## Exigences
- **FR-001** : rien n'est perdu : toute réponse reste accessible par le sélecteur de versions.
- **FR-002** : le masquage (014/022) s'applique à la question modifiée.

## Critères de réussite
- **SC-001** : revenir à la version précédente en 1 clic, avec ses réponses intactes (test).
