# Spécification fonctionnelle : Indicateur énergie et CO₂

**Branche** : `006-energie-co2` | **Créée** : 2026-11-25 | **Statut** : Implémentée
**Entrée** : « ajout d'un indicateur de consommation énergétique à la fin de la réponse, en expliquant à quoi cela correspond (par analogie) ; équivalent CO₂ également »

## Scénarios utilisateur
1. **Quand** une réponse se termine, **alors** une ligne « ⚡ énergie · CO₂ — comme <analogie> » apparaît sous la réponse ; un clic affiche le détail (source du chiffre, tokens, taille du modèle, zone électrique, autres analogies, total de la conversation, limites).
2. **Étant donné** un fournisseur qui renvoie `usage.carbon` (OpenGateLLM / Albert), **alors** ses chiffres (min–max) sont repris et signalés comme tels.
3. **Sinon**, l'énergie est estimée selon EcoLogits (tokens générés, paramètres actifs déduits du nom du modèle, latence mesurée comme plafond, PUE 1,2) ; modèle de taille inconnue → fourchette 20–400 milliards de paramètres ; tokens non fournis → estimés (≈ 4 caractères/token) et signalés.
4. Le CO₂ = énergie × intensité carbone de la zone (automatique selon l'hôte du fournisseur, ou choisie dans les paramètres).
5. Les bilans sont enregistrés avec la conversation et réaffichés à la réouverture ; l'indicateur est désactivable.

6. **Quand** l'utilisateur choisit la méthode « SAEF (SOMA AI) » dans les paramètres, **alors** l'énergie = tokens générés / 1 000 × forfait de la classe du modèle (A ≤ 10 Md ; B ≤ 70 Md ou 13–22 Md actifs ; C au-delà ou modèle fermé), cas bas (B200) à cas haut (H100) ; le nom de la méthode est affiché avec chaque résultat. Les chiffres du fournisseur restent prioritaires sauf si l'option est décochée.

## Exigences
- **FR-001** : Un tour avec outils additionne tous les appels au modèle.
- **FR-002** : `stream_options.include_usage` n'est envoyé qu'à `*.openai.com`.
- **FR-003** : L'estimation ne doit jamais interrompre la conversation (erreurs ignorées).
- **FR-004** : Les limites (ordre de grandeur, périmètre) sont affichées dans le détail.

## Critères de réussite
- **SC-001** : 500 tokens, modèle 70 Md, sans plafond de latence → ≈ 0,33 Wh ; modèle 8 Md → ≈ 0,045 Wh (tests).
- **SC-002** : Chiffres fournisseur repris à l'identique (tests).
