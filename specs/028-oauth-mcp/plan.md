# Plan d'implémentation : Connexion OAuth aux serveurs MCP

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/oauth.js` (testé, `fetch` injectable) : `parseWwwAuthenticate`, `discoverResource` (RFC 9728 : `resource_metadata` de l'en-tête 401, sinon `/.well-known/oauth-protected-resource` avec puis sans chemin ; repli « le serveur MCP est son propre serveur d'autorisation »), `discoverAuthServer` (RFC 8414 puis OpenID Connect ; PKCE S256 exigé s'il est annoncé), `registerClient` (RFC 7591, client public `none`), `pkce`, `authorizeUrl` (`resource` = serveur MCP, RFC 8707), `parseRedirect` (vérification du `state`), `exchangeCode`, `refreshTokens`, `needsRefresh` (60 s avant expiration), `login` (enchaînement complet) ; HTTPS obligatoire sauf adresse locale.
- `lib/mcp.js` : `McpError.wwwAuthenticate` (401) ; en-tête `Authorization: Bearer <jeton OAuth>` si ni token ni en-tête explicite.
- `lib/storage.js` : `server.oauth` ; `accessToken`, `refreshToken`, `clientSecret` chiffrés comme les clés d'API (mot de passe principal compris).
- `lib/tools.js` / `lib/services.js` : renouvellement avant connexion, un nouvel essai après un 401 si un renouvellement est possible, état `needsAuth` (« Authentification requise : … Se connecter ») ; jetons renouvelés enregistrés.
- `options.js` : sur 401 au test, recherche du service de connexion puis « Se connecter » (accès au serveur d'autorisation demandé **dans le clic**, `identity.launchWebAuthFlow`, identifiant client facultatif), badge « OAuth ✓ », « Se déconnecter » ; export JSON sans jetons OAuth (même avec les secrets), import qui ignore les jetons et conserve la connexion locale de même origine ; la sauvegarde chiffrée (019) les inclut.
- `manifest.json` : permission `identity`.

## Constitution
I OK (échanges uniquement avec le serveur MCP et son serveur d'autorisation, à la demande) · II OK (PKCE, `state`, HTTPS, secrets chiffrés, jamais exportés en clair) · III : `identity` justifiée (non déclarable facultative, sans avertissement), accès aux sites demandé au clic · IV tests (bibliothèque, registre, chiffrement, parcours dans les paramètres) · V aucune dépendance · VI messages actionnables.

## Suivi de complexité
Le serveur de jetons peut être sur une autre origine que le serveur d'autorisation : son accès n'est pas demandé séparément (cas rare) ; l'échec est alors signalé.
