# Spécification fonctionnelle : Masquage des données sensibles avant envoi

**Branche** : `014-masquage-donnees-sensibles` | **Créée** : 2026-12-11 | **Statut** : Implémentée
**Entrée** : « masquage des données sensibles avant envoi (e-mails, téléphones, IBAN, NIR, clés d'API) »

## Scénarios utilisateur et tests

### User Story 1 — Être prévenu avant d'envoyer une donnée sensible (P1)
**Test indépendant** : saisir « Écris à jean.dupont@exemple.fr, IBAN FR76 3000 6000 0112 3456 7890 189 » ; un bandeau signale 1 e-mail et 1 IBAN avant l'envoi.

**Scénarios d'acceptation**
1. **Étant donné** une question (ou un contexte de page joint) contenant des données sensibles, **quand** l'utilisateur envoie, **alors** un bandeau liste les types trouvés et leur nombre, et propose « Masquer et envoyer », « Envoyer tel quel » et « Annuler ».
2. **Quand** il choisit « Masquer et envoyer », **alors** le fournisseur reçoit des marqueurs (`[E-MAIL 1]`, `[IBAN 1]`…) à la place des valeurs ; la même valeur reçoit toujours le même marqueur dans la conversation.
3. Dans les réponses affichées, les marqueurs connus sont remplacés par la valeur d'origine, signalée visuellement (« masqué à l'envoi ») ; l'historique local garde les valeurs.
4. Mode « automatique » : masquage sans question, avec une notice ; mode « désactivé » : aucun contrôle.
5. Les fournisseurs locaux (localhost, réseau privé) sont exemptés par défaut (réglable).

### Cas limites
- Faux positifs limités par des contrôles de validité : clé IBAN (modulo 97), clé NIR, algorithme de Luhn pour les cartes.
- Une donnée déjà masquée n'est pas re-signalée.
- Les résultats d'outils et extraits documentaires ne sont pas filtrés (ils viennent de sources choisies par l'utilisateur) : limite documentée.

## Exigences
- **FR-001** : détection locale (aucun service externe) : e-mail, téléphone (FR et international), IBAN, NIR, carte bancaire, clés d'API et jetons courants, adresses IP.
- **FR-002** : choix explicite de l'utilisateur avant l'envoi en mode « demander » (défaut).
- **FR-003** : correspondance marqueur ↔ valeur conservée uniquement dans la conversation locale.
- **FR-004** : réglage du mode et de l'exemption des fournisseurs locaux dans Paramètres → Général.

## Critères de réussite
- **SC-001** : aucune valeur masquée n'apparaît dans la requête envoyée au fournisseur (vérifié par test).
- **SC-002** : zéro faux positif sur un numéro IBAN/NIR/carte invalide (tests).
