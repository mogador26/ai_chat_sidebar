// Feature 036 : mode « documents uniquement » (fonctions pures).
import test from "node:test";
import assert from "node:assert/strict";
import { relevantResults, checkCitations, noSourceAnswer, NO_SOURCE_PREFIX } from "../lib/grounding.js";

test("pertinence : au moins un mot significatif commun (pluriels, accents, casse ignorés)", () => {
  const results = [
    { docName: "guide.pdf", text: "Les plaquettes de frein se changent tous les 20 000 km." },
    { docName: "cuisine.txt", text: "Recette de la tarte aux pommes." },
  ];
  assert.deepEqual(relevantResults(results, "Quand changer la PLAQUETTE ?").map((r) => r.docName), ["guide.pdf"]);
  assert.deepEqual(relevantResults(results, "Quelle est la capitale du Pérou ?"), []);
  assert.equal(relevantResults(results, "et ?").length, 2, "question sans mot significatif : rien n'est écarté");
});

test("citations : phrases sans [n] signalées ; renvois inexistants ; titres, code, tableaux, refus ignorés", () => {
  const md = `## Entretien des freins

Les plaquettes se changent tous les 20 000 km [1]. Les disques durent environ deux fois plus longtemps [2].
Il faut aussi vérifier le liquide de frein chaque année.
Voici les étapes :
- Démonter la roue avec précaution et caler le véhicule [1][3].
- Remonter avec un couple de serrage adapté.

| Pièce | Durée |
|---|---|
| Disque | 40 000 km |

\`\`\`
commande sans source qui est longue
\`\`\`

Je ne trouve pas cette information dans les documents pour le liquide.
Ok.`;
  const r = checkCitations(md, 2);
  assert.deepEqual(r.uncited, ["Il faut aussi vérifier le liquide de frein chaque année.", "Remonter avec un couple de serrage adapté."]);
  assert.deepEqual(r.invalid, [3]);
  assert.equal(r.checked, 5);
  assert.ok(noSourceAnswer(["Garage"]).startsWith(`${NO_SOURCE_PREFIX} (« Garage »).`));
});
