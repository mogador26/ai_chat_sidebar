# Spécification fonctionnelle : Titre configurable et chiffrement des clés API

**Branche** : `007-titre-chiffrement` | **Créée** : 2026-11-28 | **Statut** : Implémentée
**Entrée** : « ajouter un titre configurable ; chiffrer et déchiffrer les clés API saisies ; permettre de visualiser en clair la clé d'API »

## Scénarios
1. **Titre** : l'utilisateur saisit un titre (≤ 40 caractères) dans Paramètres → Général → Affichage ; il apparaît dans l'onglet et l'en-tête des paramètres, en popup et en onglet (en tête de page), dans l'info-bulle du bouton et l'en-tête de la barre latérale (géré par Firefox).
2. **Chiffrement par défaut** : toute clé saisie (token des fournisseurs, serveurs MCP, RAG distants, valeurs d'en-têtes, clé de recherche web) est enregistrée chiffrée AES-256-GCM avec une clé du navigateur non extractible (IndexedDB) ; les clés en clair des versions antérieures sont chiffrées à l'ouverture.
3. **Mot de passe principal** (optionnel) : clé dérivée PBKDF2-SHA-256 (600 000 itérations, sel aléatoire), conservée en `storage.session` après déverrouillage ; verrouillage à la fermeture du navigateur ou à la demande ; changement, suppression ; mot de passe oublié → clés effacées, configuration conservée.
4. **Verrouillé** : bandeau de déverrouillage dans la barre latérale et sur tous les onglets des paramètres ; aucun envoi au modèle ; un enregistrement ne détruit pas les clés chiffrées existantes.
5. **Affichage en clair** : clés masquées (`sk-a…1234`) dans les listes, boutons « Afficher » / « Copier » ; bouton « Afficher » dans tous les champs de saisie de clé.

## Exigences
- **FR-001** : aucune clé ne MUST apparaître en clair dans `storage.local` (tests sur le contenu brut).
- **FR-002** : le changement de clé (mot de passe ajouté, changé, supprimé) MUST ré-chiffrer tous les secrets en une seule écriture.
- **FR-003** : le mot de passe ne MUST jamais être enregistré ; seule une valeur de contrôle chiffrée l'est.
- **Limite documentée** : sans mot de passe principal, une copie complète du profil Firefox emporte aussi la clé du navigateur.
