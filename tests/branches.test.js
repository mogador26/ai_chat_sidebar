// Feature 025 : modifier une question et relancer — versions de la suite de la conversation.
import test from "node:test";
import assert from "node:assert/strict";
import { editAt, switchVersion, versionInfo, rebuildContent } from "../lib/branches.js";

const u = (t) => ({ role: "user", content: t });
const a = (t) => ({ role: "assistant", content: t });

test("modifier : la suite est mise de côté, la conversation repart de la question modifiée ; rien n'est perdu", () => {
  const conv = { messages: [u("Q1"), a("R1"), u("Q2"), a("R2"), u("Q3"), a("R3")], summary: { text: "s", upTo: 4 } };
  editAt(conv, 2, u("Q2 bis"));
  assert.deepEqual(conv.messages.map((m) => m.content), ["Q1", "R1", "Q2 bis"]);
  assert.deepEqual(versionInfo(conv, 2), { current: 1, total: 2 });
  assert.equal(conv.summary, undefined, "résumé postérieur au point modifié abandonné");
  conv.messages.push(a("R2 bis"));
  switchVersion(conv, 2, 0);
  assert.deepEqual(conv.messages.map((m) => m.content), ["Q1", "R1", "Q2", "R2", "Q3", "R3"]);
  assert.deepEqual(versionInfo(conv, 2), { current: 0, total: 2 });
  switchVersion(conv, 2, 1);
  assert.deepEqual(conv.messages.map((m) => m.content), ["Q1", "R1", "Q2 bis", "R2 bis"]);
  assert.equal(versionInfo(conv, 0), null);
});

test("versions imbriquées : les versions plus loin suivent leur branche", () => {
  const conv = { messages: [u("Q1"), a("R1"), u("Q2"), a("R2")] };
  editAt(conv, 2, u("Q2b"));
  conv.messages.push(a("R2b"), u("Q3b"), a("R3b"));
  editAt(conv, 4, u("Q3c")); // version plus loin, dans la branche « b »
  conv.messages.push(a("R3c"));
  assert.deepEqual(versionInfo(conv, 4), { current: 1, total: 2 });
  switchVersion(conv, 2, 0); // retour à la branche d'origine : pas de versions en 4
  assert.deepEqual(conv.messages.map((m) => m.content), ["Q1", "R1", "Q2", "R2"]);
  assert.equal(versionInfo(conv, 4), null);
  switchVersion(conv, 2, 1); // la branche « b » retrouve ses propres versions
  assert.deepEqual(conv.messages.map((m) => m.content), ["Q1", "R1", "Q2b", "R2b", "Q3c", "R3c"]);
  assert.deepEqual(versionInfo(conv, 4), { current: 1, total: 2 });
  switchVersion(conv, 4, 0);
  assert.deepEqual(conv.messages.map((m) => m.content), ["Q1", "R1", "Q2b", "R2b", "Q3b", "R3b"]);
  // Sérialisable (enregistrement, export, sauvegarde)
  assert.deepEqual(JSON.parse(JSON.stringify(conv)), conv);
});

test("contenu reconstruit : nouvelle question + contexte joint d'origine", () => {
  assert.equal(rebuildContent({ content: "Q" }, "Q modifiée"), "Q modifiée");
  assert.equal(rebuildContent({ content: "Q\n\nContenu…", display: "Q", suffix: "\n\nContenu de la page…" }, "Nouvelle"), "Nouvelle\n\nContenu de la page…");
});
