# Spécification fonctionnelle : Page d'accueil — données transmises

**Branche** : `034-page-accueil` | **Créée** : 2026-12-12 | **Statut** : Implémentée
**Entrée** : « À l'installation dans Firefox, l'extension indique qu'elle collecte des données. Peut-on préciser pourquoi ? » — retenu : une page d'accueil au premier lancement.

## Contexte
Depuis Firefox 140, la fenêtre d'installation liste les catégories de données que l'extension transmet hors du navigateur (déclarées dans le manifeste). Son texte est fixé par Firefox : impossible d'y expliquer que les données ne vont qu'aux services configurés par l'utilisateur. Les catégories déclarées ne changent pas (toutes restent obligatoires).

## Scénarios utilisateur et tests
1. **Quand** l'extension est installée pour la première fois, **alors** un onglet « Bienvenue » s'ouvre (à la place des paramètres) ; il ne s'ouvre pas lors d'une mise à jour.
2. La page explique, pour chaque catégorie annoncée par Firefox (communications personnelles, informations d'authentification, contenu des sites web) : ce qui est envoyé, à qui, et quand.
3. Elle rappelle : aucun serveur propre, aucune télémétrie ; rien ne quitte la machine avec un fournisseur local ; ce qui reste chiffré dans le navigateur ; les protections disponibles (mot de passe principal, durée de conservation, masquage, confirmation des outils).
4. Deux boutons : « Configurer un fournisseur » (paramètres) et « Ouvrir le chat » (barre latérale ; onglet sur Android).
5. La page reste accessible depuis Paramètres → Général → « Données transmises et confidentialité ».

## Exigences
- **FR-001** : contenu statique (aucun HTML dynamique) ; le titre configuré de l'application est appliqué.
- **FR-002** : toute catégorie déclarée dans `data_collection_permissions` a une ligne dans la page, et la page n'en annonce aucune autre (test bloquant).
- **FR-003** : conforme WCAG 2.1 AA (audit axe-core), lisible à 360 px de large.
- **FR-004** : le même texte sert de politique de confidentialité pour addons.mozilla.org (`PRIVACY.md`).

## Critères de réussite
- **SC-001** : page ouverte à l'installation dans un vrai Firefox (test), 0 violation d'accessibilité (test).
