# Spécification fonctionnelle : Connexion OAuth aux serveurs MCP

**Branche** : `028-oauth-mcp` | **Créée** : 2026-12-12 | **Statut** : Implémentée
**Entrée** : « connexion OAuth aux serveurs MCP, selon la norme d'autorisation MCP »

## Scénarios utilisateur et tests
1. **Quand** un serveur MCP répond « authentification requise » (HTTP 401), **alors** sa carte propose « Se connecter » au lieu d'une erreur, avec le nom du serveur d'autorisation détecté.
2. « Se connecter » demande les autorisations nécessaires (fenêtre de connexion du navigateur, accès au serveur d'autorisation), ouvre la page de connexion du service ; après accord de l'utilisateur, le serveur est connecté et ses outils apparaissent.
3. Les jetons sont chiffrés comme les clés d'API, renouvelés automatiquement avant expiration ; « Se déconnecter » les efface.
4. Un identifiant client peut être saisi si le serveur n'accepte pas l'enregistrement automatique.

### Cas limites
- Connexion annulée ou refusée : message clair, aucune donnée conservée.
- Jeton de renouvellement expiré : retour à l'état « Se connecter ».
- Les jetons ne sont jamais exportés en clair (export JSON) ; ils sont inclus dans la sauvegarde chiffrée.

## Exigences
- **FR-001** : découverte (métadonnées de la ressource protégée, puis du serveur d'autorisation), enregistrement dynamique du client si proposé, code d'autorisation avec PKCE (S256), paramètre `resource` désignant le serveur MCP.
- **FR-002** : nouvelle permission `identity` (fenêtre de connexion du navigateur). Firefox ne permet pas de la déclarer facultative ; elle n'affiche pas d'avertissement à l'installation et ne donne accès à aucune donnée. L'accès au serveur d'autorisation reste facultatif et est demandé au clic « Se connecter ».
- **FR-003** : seuls des serveurs d'autorisation en HTTPS sont acceptés (sauf adresse locale).

## Critères de réussite
- **SC-001** : un serveur MCP protégé par OAuth est utilisable en 2 clics après sa détection (test avec serveurs simulés).
