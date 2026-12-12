# Politique de confidentialité — AI Chat Sidebar

**Aucun serveur propre, aucune télémétrie.** L'éditeur de l'extension ne reçoit aucune donnée : ni messages, ni clés, ni statistiques d'usage.

Firefox appelle « collecte » toute donnée qu'une extension transmet hors du navigateur, même vers un service choisi par l'utilisateur. AI Chat Sidebar transmet des données **uniquement aux services que vous configurez** (fournisseur d'IA, serveurs MCP, services documentaires, moteur de recherche). Avec un fournisseur installé sur votre ordinateur (Ollama, LM Studio…), rien ne quitte votre machine.

| Catégorie déclarée à Firefox | Ce qui est envoyé | À qui | Quand |
|---|---|---|---|
| Communications personnelles | Vos questions, l'historique de la conversation en cours, les fichiers joints | Le fournisseur d'IA choisi (et les outils que vous approuvez) | À chaque message envoyé |
| Informations d'authentification | Clés d'API, jetons de connexion (OAuth) | Uniquement le service auquel chaque clé appartient | À chaque requête vers ce service |
| Contenu des sites web | Texte d'une page ou d'une sélection (jamais les champs de formulaire ni les mots de passe) | Le fournisseur d'IA choisi ; votre base documentaire locale si vous l'y ajoutez | Seulement à votre demande (bouton « Page », clic droit, mise à jour d'une page capturée) |

## Données conservées dans le navigateur
Conversations, base documentaire, prompts, assistants et bilan énergie restent dans votre profil Firefox, chiffrés (AES-256-GCM). Un mot de passe principal facultatif les rend illisibles sans lui. Vous pouvez fixer une durée de conservation des conversations, masquer les données sensibles avant chaque envoi, exporter ou supprimer vos données à tout moment ; désinstaller l'extension efface ces données.

Les services que vous configurez traitent les données selon leurs propres conditions : consultez celles de votre fournisseur d'IA.

Cette politique est aussi affichée dans l'extension (page d'accueil, ouverte à l'installation ; Paramètres → Général → « Données transmises et confidentialité »).
