// Feature 015 : recherche plein texte dans l'historique, export Markdown / JSON.
import test from "node:test";
import assert from "node:assert/strict";
import { searchConversations, toMarkdown, exportAll, fileName } from "../lib/history.js";

const conv = (id, title, msgs, t = 1765440000000) => ({ id, title, createdAt: t, updatedAt: t, model: "m1", messages: msgs });
const C1 = conv("c1", "Freins", [
  { role: "user", content: "Quand changer les plaquettes ?" },
  { role: "assistant", content: "Tous les 20 000 km environ.", model: "m1", sources: [{ n: 1, docName: "manuel.pdf", page: 3, url: "https://garage.example/manuel.pdf", text: "…" }] },
]);
const C2 = conv("c2", "Recette", [
  { role: "user", content: "x".repeat(10) + " Question longue …", display: "Une crème brûlée ?", context: { kind: "page", title: "Cuisine", url: "https://cuisine.example/" } },
  { role: "assistant", content: "", toolCalls: [{ id: "t1", name: "web_search", arguments: { query: "crème brûlée" } }] },
  { role: "tool", toolCallId: "t1", name: "web_search", content: "résultats…" },
  { role: "assistant", content: "Il faut de la **crème**, des œufs et du sucre.", model: "m2" },
]);

test("recherche : titre ou contenu, tous les mots, sans accents ni casse, extrait autour du mot", () => {
  assert.deepEqual(searchConversations([C1, C2], "").map((r) => r.id), ["c1", "c2"]);
  assert.deepEqual(searchConversations([C1, C2], "freins").map((r) => r.id), ["c1"]);
  const [r] = searchConversations([C1, C2], "CREME oeufs");
  assert.equal(r.id, "c2");
  assert.match(r.snippet, /des œufs et du sucre/);
  assert.deepEqual(searchConversations([C1, C2], "plaquettes 20 000").map((r) => r.id), ["c1"]);
  assert.deepEqual(searchConversations([C1, C2], "plaquettes sucre"), []);
  assert.deepEqual(searchConversations([C1, C2], "résultats").map((r) => r.id), [], "résultats d'outils exclus");
});

test("export Markdown : titre, date, questions affichées, réponses, sources, outils résumés, contexte de page en référence", () => {
  const md = toMarkdown(C2);
  assert.match(md, /^# Recette\n/);
  assert.match(md, /## Vous\n\nUne crème brûlée \?\n\n> Contexte joint : page « Cuisine » — https:\/\/cuisine.example\//);
  assert.ok(!md.includes("xxxxxxxxxx"), "texte complet du contexte non exporté");
  assert.match(md, /> Outil utilisé : web_search/);
  assert.match(md, /## Assistant \(m2\)\n\nIl faut de la \*\*crème\*\*/);
  const md1 = toMarkdown(C1);
  assert.match(md1, /\*\*Sources\*\*\n\n1\. manuel\.pdf, p\. 3 — https:\/\/garage\.example\/manuel\.pdf/);
  assert.equal(fileName(C2, "md"), "recette.md");
});

test("export JSON global : format versionné, conversations complètes", () => {
  const j = JSON.parse(exportAll([C1, C2]));
  assert.equal(j.format, "ai-chat-sidebar-conversations");
  assert.equal(j.version, 1);
  assert.equal(j.conversations.length, 2);
  assert.equal(j.conversations[1].messages[3].content, "Il faut de la **crème**, des œufs et du sucre.");
});
