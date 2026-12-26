# Spécification fonctionnelle : Configuration imposée par l'organisation

**Branche** : `035-politique-organisation` | **Créée** : 2026-12-26 | **Statut** : Implémentée
**Entrée** : « un administrateur peut fixer certains réglages par les stratégies d'entreprise de Firefox (`policies.json`), sans serveur. »

## Contexte
Firefox transmet aux extensions la section `3rdparty.Extensions.<identifiant>` de ses stratégies d'entreprise (`policies.json`, GPO, Intune, profils macOS) via `browser.storage.managed` (permission `storage`, déjà déclarée). Aucun serveur, aucune permission nouvelle.

## Scénarios utilisateur et tests
1. **Quand** une stratégie est présente, **alors** les Paramètres affichent un bandeau « 🏢 Réglages gérés par votre organisation » (message de l'administrateur, liste des règles) et les champs concernés sont verrouillés avec la mention « imposé par votre organisation ».
2. **Fournisseurs autorisés** (`allowedProviderUrls`, préfixes d'adresse) : un fournisseur hors liste est marqué « bloqué par votre organisation », l'envoi est refusé avec ce motif ; l'ajout d'un tel fournisseur est refusé à l'enregistrement.
3. **Fournisseurs fournis** (`providers`) : ajoutés automatiquement (nom, type, adresse, tarifs) ; l'utilisateur saisit seulement sa clé et ses modèles ; ils ne peuvent être ni supprimés ni réorientés.
4. **Confidentiel obligatoire** (`localOnly`) : seuls les fournisseurs, serveurs MCP et services documentaires à adresse locale sont utilisables ; recherche web désactivée.
5. **Recherche web** (`disableWebSearch`, `allowedWebEngines`) ; **MCP** (`disableMcp`, `allowedMcpUrls`).
6. **Durée de conservation maximale** (`maxRetentionDays`) : « illimitée » et les durées supérieures ne sont plus proposées.
7. **Masquage minimal** (`redactMode` : `ask` ou `auto`) : le mode « désactivé » n'est plus proposé.
8. **Journal des envois obligatoire** (`sendLog: true`, feature 037).
9. Valeurs invalides ignorées (signalées dans le bandeau) ; une stratégie absente ne change rien.

## Exigences
- **FR-001** : la stratégie l'emporte sur les réglages de l'utilisateur et des assistants ; elle n'est jamais enregistrée dans le stockage local (ni exportée ni sauvegardée).
- **FR-002** : documentation pour les administrateurs (exemple `policies.json`, clés, effets) dans INSTALL.md.

## Critères de réussite
- **SC-001** : chaque règle est vérifiée par un test (lecture, application, interface).
