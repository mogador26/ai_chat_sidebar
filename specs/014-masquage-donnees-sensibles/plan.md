# Plan d'implémentation : Masquage des données sensibles

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/redact.js` (pur, testé) : détecteurs par expressions régulières **avec contrôle de validité** (IBAN modulo 97, NIR clé 97 avec Corse 2A/2B, Luhn pour les cartes, préfixes connus des clés d'API : `sk-`, `ghp_`, `github_pat_`, `xox?-`, `AKIA`, `AIza`, `glpat-`, JWT), sans chevauchement (priorité : clés, e-mail, IBAN, NIR, carte, téléphone, IP) ; marqueurs déjà présents ignorés.
- `redact(text, map)` : marqueurs stables par valeur normalisée (casse des e-mails, espaces des numéros) ; `map` conservée dans la conversation (`conv.redactions`).
- `sidebar.js` : `send()` → `redactionDecision()` (bandeau `role=alertdialog` : Masquer et envoyer / Envoyer tel quel / Annuler) ; `msg.content` masqué, `msg.display` d'origine, `msg.redacted` = nombre ; réponses : marqueurs connus remplacés à l'affichage par `<mark class="unmasked">` (DOM, jamais de HTML).
- Réglages `redactMode` (ask/auto/off) et `redactExemptLocal` ; Paramètres → Général → Données sensibles.

## Constitution
I renforcé (moins de données personnelles vers les fournisseurs) · II OK (marqueurs = texte) · III aucune permission · IV tests unitaires + intégration · V aucune dépendance · VI OK.

## Limites
Détection heuristique : noms, adresses postales et données métier ne sont pas détectés ; résultats d'outils et extraits RAG non filtrés.
