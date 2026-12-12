// Feature 027 : source précise (surlignage, document reconstitué, limitation à certains documents).
import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import { highlightParts, queryWords, mergeChunks } from "../lib/sourceview.js";
import { chunkText } from "../lib/rag.js";
import * as ragdb from "../lib/ragdb.js";

test("surlignage : mots de la recherche (accents, casse, pluriels), mots vides ignorés", () => {
  assert.deepEqual(queryWords("Quand changer les plaquettes de frein ?"), ["quand", "chang", "plaquett", "frein"]);
  assert.deepEqual(highlightParts("contrôle régulier", "contrôler"), [{ mark: "contrôle" }, " régulier"]);
  assert.deepEqual(highlightParts("Les Plaquettes de FREINS s'usent ; changer tôt.", "plaquette frein changer"), ["Les ", { mark: "Plaquettes" }, " de ", { mark: "FREINS" }, " s'usent ; ", { mark: "changer" }, " tôt."]);
  assert.deepEqual(highlightParts("Œuvre éclairée", "oeuvre eclairee"), [{ mark: "Œuvre" }, " ", { mark: "éclairée" }]);
  assert.deepEqual(highlightParts("rien", ""), ["rien"]);
});

test("document reconstitué : chevauchements des extraits retirés", () => {
  const text = Array.from({ length: 40 }, (_, i) => `Phrase numéro ${i} du document de test.`).join(" ");
  const chunks = chunkText(text, { size: 200, overlap: 60 }).map((t, idx) => ({ idx, text: t }));
  assert.ok(chunks.length > 3);
  const merged = mergeChunks(chunks).map((c) => c.text).join(" ");
  assert.equal(merged.replace(/\s+/g, " "), text);
});

test("ragdb : limitation de la recherche à certains documents ; extraits d'un document dans l'ordre", async () => {
  const col = await ragdb.createCollection("Garage");
  const d1 = await ragdb.addDocument(col.id, { name: "freins.txt", text: "Les plaquettes de frein s'usent vite." });
  const d2 = await ragdb.addDocument(col.id, { name: "pneus.txt", text: "Les pneus et les plaquettes de frein sont contrôlés." });
  const all = await ragdb.search({ collectionIds: [col.id], query: "plaquettes frein" });
  assert.equal(all.results.length, 2);
  const only = await ragdb.search({ collectionIds: [col.id], query: "plaquettes frein", docIds: [d2] });
  assert.deepEqual(only.results.map((r) => r.docName), ["pneus.txt"]);
  assert.equal(only.results[0].docId, d2);
  const doc = await ragdb.documentChunks(d1);
  assert.equal(doc.doc.name, "freins.txt");
  assert.equal(doc.chunks[0].text, "Les plaquettes de frein s'usent vite.");
  assert.equal(await ragdb.documentChunks("doc_absent"), null);
});
