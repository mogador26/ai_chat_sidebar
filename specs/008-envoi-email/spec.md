# Spécification fonctionnelle : Envoi d'une réponse par e-mail

**Branche** : `008-envoi-email` | **Créée** : 2026-11-28 | **Statut** : Implémentée
**Entrée** : « ajouter la possibilité d'envoyer un e-mail depuis le chat » — choix de l'utilisateur : messagerie habituelle (mailto), déclenchement par l'utilisateur seulement.

## Scénarios
1. **Quand** l'utilisateur clique « E-mail » sous une réponse, **alors** un formulaire s'ouvre : À, Cc, Objet (d'après la question), case « Inclure ma question », texte modifiable.
2. **Quand** il clique « Ouvrir dans ma messagerie », **alors** les adresses sont validées et sa messagerie s'ouvre avec le brouillon (lien `mailto:` RFC 6068) ; il envoie lui-même.
3. **Étant donné** un lien > 2 000 caractères, **alors** le texte est copié dans le presse-papiers et le brouillon indique de le coller.
4. Les derniers destinataires sont proposés ensuite (`emailLastTo`).

## Exigences
- **FR-001** : l'extension MUST ne jamais envoyer d'e-mail elle-même ; aucun outil d'envoi n'est proposé au modèle.
- **FR-002** : les adresses MUST être validées ; objet sur une ligne ; pas d'injection d'en-têtes (`?bcc=`, sauts de ligne).
- **Limite** : ouverture via `tabs.create` (repli : lien cliqué) à vérifier dans Firefox avec une application et une messagerie web.
