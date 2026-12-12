// Feature 033 : pages capturées à jour (comparaison, relecture, remplacement).
import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import * as ragdb from "../lib/ragdb.js";
import { similarity, checkPage, replacePage, isRefreshable, storedText, changeLabel } from "../lib/pagerefresh.js";

const LONG = Array.from({ length: 60 }, (_, i) => `Phrase numéro ${i} du guide de maintenance des freins.`).join(" ");

test("ressemblance : tolérante à la mise en page, sensible aux changements de fond", () => {
  assert.equal(similarity(LONG, LONG.replace(/\. /g, ".\n\n  ").toUpperCase()), 1);
  assert.ok(similarity(LONG, `${LONG} Mentions légales.`) > 0.85);
  assert.ok(similarity(LONG, LONG.slice(0, LONG.length / 2) + " Nouveau chapitre sur les plaquettes céramiques.".repeat(20)) < 0.85);
  assert.equal(similarity("", ""), 1);
  assert.match(changeLabel(0.4), /60 %/);
});

test("pages concernées : capture de page avec adresse web (pas les extraits sélectionnés)", () => {
  assert.ok(isRefreshable({ source: "page", url: "https://a.example/x" }));
  assert.ok(!isRefreshable({ source: "selection", url: "https://a.example/x" }));
  assert.ok(!isRefreshable({ source: null, url: null }));
});

test("vérifier puis mettre à jour : inchangée, modifiée, inaccessible ; remplacement avec nouvelle date", async () => {
  const col = await ragdb.createCollection("Navigation");
  const id = await ragdb.addDocument(col.id, { name: "Guide", text: LONG, url: "https://a.example/guide", source: "page" }, { chunkSize: 300, overlap: 50 });
  const [doc] = await ragdb.listDocuments(col.id);
  assert.ok(similarity(await storedText(id), LONG) > 0.99, "texte recousu sans chevauchements");

  const same = await checkPage(doc, { fetchPage: async (url) => ({ title: "Guide", url, text: LONG }) });
  assert.equal(same.status, "same");
  const bad = await checkPage(doc, { fetchPage: async () => Promise.reject(new Error("HTTP 404 pour https://a.example/guide")) });
  assert.deepEqual(bad, { status: "error", error: "HTTP 404 pour https://a.example/guide" });
  const NEW = "Nouvelle version : les plaquettes se changent tous les 30 000 km selon le constructeur.";
  const changed = await checkPage(doc, { fetchPage: async (url) => ({ title: "Guide", url, text: NEW }) });
  assert.equal(changed.status, "changed");

  await new Promise((r) => setTimeout(r, 5));
  await replacePage(col.id, doc, changed.page);
  const docs = await ragdb.listDocuments(col.id);
  assert.equal(docs.length, 1);
  assert.equal(docs[0].name, "Guide");
  assert.equal(docs[0].source, "page");
  assert.ok(docs[0].addedAt > doc.addedAt);
  const { results: hits } = await ragdb.search({ collectionIds: [col.id], query: "plaquettes 30 000 km" });
  assert.match(hits[0].text, /30 000 km/);
});
