# Plan d'implémentation : Journal local des envois

**Spec** : [spec.md](spec.md)

## Résumé
- `lib/sendlog.js` (nouveau) : `makeEntry` (liste fermée de champs, textes tronqués), `pruneLog` (durée de conservation ou 400 jours, 10 000 entrées), `sendLogToCsv` (BOM, « ; », formules neutralisées).
- `lib/storage.js` : `appendSendLog` (file d'écriture, bloc chiffré avec la clé du coffre ; coffre verrouillé → attente en mémoire), `loadSendLog`, `clearSendLog` ; re-chiffré par `rekey` (supprimé si la clé est perdue).
- Barre latérale (`runTurn`) : métadonnées collectées depuis les événements de l'agent (outils, masquages, sources, énergie, coût, interruption, refus local) ; tokens envoyés estimés.
- Paramètres → Général : activation (imposable, feature 035), 20 dernières entrées, export CSV, effacement (masqué si imposé).

## Constitution
I (local, aucun contenu, chiffré, conservation limitée) — OK.
