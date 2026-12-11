# Plan d'implémentation : Sauvegarde et restauration chiffrées

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/backup.js` (testé) : fichier `AICHATBK1\n` + en-tête JSON + contenu `AES-256-GCM(gzip(JSON))` ; clé PBKDF2-SHA-256, 600 000 itérations, sel de 16 octets, IV de 12 octets ; **en-tête authentifié** (données associées) ; phrase de passe ≥ 12 caractères ; erreurs explicites (autre fichier, version inconnue, phrase incorrecte ou fichier altéré) ; itérations acceptées bornées (100 000 – 5 000 000) ; `describeBackup` pour le résumé.
- `lib/backupdata.js` : `collectBackup(include)` (configuration avec clés déchiffrées — refus si verrouillées —, prompts et assistants, conversations, collections via `ragdb.exportCollection`, bilan énergie) ; `restoreBackup` (fusion par identifiant, clés re-chiffrées par `storage`, `approvedTools` / `confirmTools` jamais restaurés, conversations écrites telles quelles, collections remplacées en une transaction, bilan fusionné par jour).
- `lib/ragdb.js` : `exportCollection` / `importCollection` (embeddings `Float32Array` ↔ base64).
- `options.js` (Général) : choix des contenus, phrase de passe + confirmation, téléchargement `.aichat-backup` ; restauration en 2 temps (lire → résumé → « Restaurer ») ; accès aux serveurs restaurés demandé dans le clic « Restaurer ». L'export JSON existant reste disponible (non chiffré).

## Constitution
I OK (aucun réseau) · II OK (rien n'est exécuté depuis le fichier ; règles de l'import conservées) · III permissions demandées dans le geste · IV tests unitaires + aller-retour complet · V aucune dépendance (Web Crypto, CompressionStream) · VI OK.
