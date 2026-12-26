# Spécification fonctionnelle : Mode « documents uniquement »

**Branche** : `036-documents-uniquement` | **Créée** : 2026-12-26 | **Statut** : Implémentée
**Entrée** : « l'assistant répond seulement à partir de la base documentaire, refuse s'il ne trouve aucune source pertinente, et signale les phrases qui ne s'appuient sur aucune citation. »

## Scénarios utilisateur et tests
1. Réglage « Répondre uniquement à partir des documents » dans le panneau Outils de la barre latérale, et par assistant (Paramètres → Assistants). Actif seulement si au moins une collection est sélectionnée (sinon avertissement).
2. **Quand** il est actif, **alors** la question est recherchée dans les collections avant l'envoi ; **si** aucun extrait ne partage de mot significatif avec la question, **alors** aucun appel au modèle n'a lieu et la réponse indique « Je ne trouve pas d'information sur ce sujet dans vos documents » (avec les collections consultées).
3. Sinon, le modèle reçoit la consigne de n'utiliser que les extraits, de citer [n] pour chaque affirmation et de dire ce qui manque ; les outils web et MCP ne sont pas proposés.
4. Après la réponse, les phrases sans renvoi [n] et les renvois vers une source inexistante sont signalés sous la réponse (« ⚠ 2 phrases sans source », liste dépliable). Le signalement est conservé dans l'historique.

## Exigences
- **FR-001** : contrôle local, sans appel supplémentaire au modèle.
- **FR-002** : titres, listes de sources, phrases très courtes (< 25 caractères) et la phrase de refus ne sont pas signalés.

## Limites
- La pertinence est jugée sur les mots communs (accents, casse et pluriels ignorés) : une question formulée avec des synonymes absents des documents est refusée.
- Une phrase citée peut rester mal paraphrasée : le contrôle vérifie la présence d'une source, pas sa fidélité.
