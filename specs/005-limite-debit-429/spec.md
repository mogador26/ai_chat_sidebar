# Spécification fonctionnelle : Attente et relance après une limite de débit (HTTP 429)

**Branche** : `005-limite-debit-429` | **Créée** : 2026-10-31 | **Statut** : Implémentée
**Dépend de** : 001-chat-multi-fournisseurs
**Entrée** : « si l'API LLM renvoie un code HTTP 429, mets-toi en attente pendant 3 minutes (valeur paramétrable) et propose une relance afin de poursuivre la question »

## Scénarios utilisateur et tests *(obligatoire)*

### User Story 1 — Attente puis relance proposée (Priorité : P1)
Quand l'API répond 429, l'utilisateur voit une mise en attente avec compte à rebours, puis une proposition de relancer sa question.

**Test indépendant** : serveur simulé répondant 429 une fois puis une réponse normale ; attente réglée à 1 s.

**Scénarios d'acceptation**
1. **Étant donné** une réponse HTTP 429, **quand** elle survient, **alors** une boîte « Limite de requêtes atteinte (HTTP 429) » apparaît avec un compte à rebours (défaut 3:00) à la place de l'erreur générique.
2. **Quand** le délai est écoulé, **alors** le message indique qu'on peut relancer et le bouton devient « Relancer ».
3. **Quand** l'utilisateur clique « Relancer », **alors** la même question est renvoyée (sans doublon dans l'historique) avec le fournisseur et le modèle actuellement sélectionnés, et la conversation se poursuit.
4. **Quand** il clique « Relancer maintenant » avant la fin, **alors** la relance part immédiatement.
5. **Quand** il clique « Annuler », **alors** la boîte disparaît et rien n'est relancé.
6. **Pendant** l'attente, **alors** la saisie reste libre ; envoyer un autre message, régénérer ou changer de conversation annule l'attente.

### User Story 2 — Durée paramétrable et Retry-After (Priorité : P1)
L'utilisateur règle la durée dans Paramètres → Général ; un en-tête `Retry-After` plus long est respecté.

**Scénarios d'acceptation**
1. **Étant donné** une durée réglée à N secondes (1–3600), **alors** le compte à rebours part de N.
2. **Étant donné** un `Retry-After` supérieur à N, **alors** l'attente est de `Retry-After` (plafonnée à 1 h) et le message le précise.

### User Story 3 — Relance automatique optionnelle (Priorité : P3)
Une option relance seule la question à la fin du délai, 3 fois consécutives au plus.

### Cas limites
- Un 429 en cours de boucle d'outils : la relance reprend à partir de l'historique conservé.
- Popup ou barre latérale fermés pendant l'attente : le compte à rebours est perdu *(limite documentée)*.
- Le compte à rebours se base sur une échéance (horloge), pas sur le nombre de ticks, donc reste juste si le navigateur ralentit les minuteries.

## Exigences *(obligatoire)*
- **FR-001** : Une réponse HTTP 429 de l'API de chat MUST déclencher une attente, pas une simple erreur.
- **FR-002** : La durée d'attente MUST être paramétrable (`rateLimitWaitSec`, défaut 180 s, 1–3600 s).
- **FR-003** : Un en-tête `Retry-After` (secondes ou date HTTP) MUST être lu ; si supérieur à la durée réglée, il l'emporte (plafond 3600 s).
- **FR-004** : À la fin du délai, le système MUST proposer la relance ; « Relancer maintenant » et « Annuler » MUST être disponibles pendant l'attente.
- **FR-005** : La relance MUST rejouer le tour avec le fournisseur/modèle courants, sans dupliquer le message utilisateur.
- **FR-006** : L'option `rateLimitAutoRetry` (désactivée par défaut) MUST relancer automatiquement, 3 fois consécutives au plus ; le compteur repart à zéro à chaque nouveau message.
- **FR-007** : Le message d'erreur 429 (`describeError`) MUST inclure la réponse du serveur et un conseil.

## Critères de réussite
- **SC-001** : 100 % des 429 simulés mènent à l'attente puis à une réponse après relance, sans perte de la question.
- **SC-002** : Aucune requête n'est émise pendant l'attente sans action de l'utilisateur (hors option automatique).
