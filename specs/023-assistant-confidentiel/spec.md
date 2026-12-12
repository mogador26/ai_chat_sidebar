# Spécification fonctionnelle : Assistant « confidentiel » (local uniquement)

**Branche** : `023-assistant-confidentiel` | **Créée** : 2026-12-12 | **Statut** : Implémentée
**Entrée** : « assistant confidentiel : n'accepte que des fournisseurs locaux (Ollama, LM Studio) et le signale par un badge ; aucune donnée ne quitte la machine »

## Scénarios utilisateur et tests
1. Un assistant peut être marqué « Confidentiel — local uniquement ».
2. **Quand** il est actif, **alors** : un badge « 🔒 Local » s'affiche en haut du chat ; un envoi avec un fournisseur distant est **bloqué** avec un message qui invite à choisir un fournisseur local ; la recherche web est coupée ; seuls les serveurs MCP et services RAG à adresse locale restent disponibles ; la recherche documentaire n'utilise un modèle d'embeddings que s'il est local (sinon recherche lexicale, signalée).
3. Hors assistant confidentiel, un badge discret indique quand le fournisseur courant est local.
4. Le résumé des longues conversations (017) utilise le même fournisseur local.

### Cas limites
- Aucun fournisseur local configuré : le formulaire de l'assistant le signale ; le chat explique comment en ajouter un.
- « Local » = localhost, 127.0.0.0/8, ::1, réseaux privés (10/8, 172.16/12, 192.168/16), `.local`.

## Exigences
- **FR-001** : le blocage s'applique avant tout envoi réseau (question, résumé, embeddings, outils).
- **FR-002** : l'envoi par e-mail (messagerie de l'utilisateur) reste possible : il n'envoie rien lui-même.

## Critères de réussite
- **SC-001** : avec l'assistant confidentiel, aucune requête ne part vers une adresse non locale (test avec serveurs simulés).
