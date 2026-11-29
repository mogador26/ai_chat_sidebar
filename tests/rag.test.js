import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import { chunkText, tokenize, BM25, topKByVector, rrf } from "../lib/rag.js";
import * as db from "../lib/ragdb.js";
import { normalizeVec } from "../lib/util.js";

test("tokenize : accents, pluriels, mots vides", () => {
  assert.deepEqual(tokenize("Les ÉLÈVES du collège, the Quick-Brown foxes!"), ["eleve", "college", "quick", "brown", "foxe"]);
});

test("chunkText : taille maximale, recouvrement, rien de perdu, pas de chunk vide", () => {
  // Paragraphes de ~540 caractères (> size) : coupés par phrases, donc recouvrement applicable.
  const para = (n) => Array.from({ length: 16 }, (_, i) => `Phrase numéro ${n}-${i} du paragraphe.`).join(" ");
  const text = [para(1), para(2), para(3), para(4)].join("\n\n");
  const size = 400;
  const overlap = 80;
  const chunks = chunkText(text, { size, overlap });
  assert.ok(chunks.length > 4);
  for (const c of chunks) {
    assert.ok(c.trim().length > 0);
    assert.ok(c.length <= size + overlap, `chunk trop long: ${c.length}`);
  }
  // Toutes les phrases sont présentes quelque part
  for (let n = 1; n <= 4; n++) for (let i = 0; i < 16; i++) assert.ok(chunks.some((c) => c.includes(`${n}-${i} `)), `manquant ${n}-${i}`);
  // Recouvrement : le début d'un chunk reprend la fin du précédent
  let overlapped = 0;
  for (let i = 1; i < chunks.length; i++) {
    const firstSentence = chunks[i].split(/(?<=\.)\s/)[0];
    if (chunks[i - 1].includes(firstSentence)) overlapped++;
  }
  assert.ok(overlapped >= chunks.length / 2, "recouvrement attendu");
});

test("chunkText : texte court, vide, mot géant sans espace, CRLF", () => {
  assert.deepEqual(chunkText("  "), []);
  assert.deepEqual(chunkText("Bonjour."), ["Bonjour."]);
  const giant = "x".repeat(2500);
  const out = chunkText(giant, { size: 1000, overlap: 100 });
  assert.equal(out.join("").length, 2500);
  assert.ok(out.every((c) => c.length <= 1000));
  assert.deepEqual(chunkText("a\r\n\r\nb", { size: 100 }), ["a\n\nb"]);
});

test("BM25 : classement pertinent, insensible aux accents, scores nuls exclus", () => {
  const idx = new BM25([
    { id: 1, text: "Le chat dort sur le canapé du salon." },
    { id: 2, text: "Recette de la tarte aux pommes et à la cannelle." },
    { id: 3, text: "Le chien et le chat jouent dans le jardin, le chat court." },
  ]);
  const r = idx.search("chats jardin", 5);
  assert.deepEqual(r.map((x) => x.id), [3, 1]);
  assert.deepEqual(idx.search("pomme", 5).map((x) => x.id), [2]);
  assert.deepEqual(idx.search("canape", 5).map((x) => x.id), [1]);
  assert.deepEqual(idx.search("zzz", 5), []);
});

test("topKByVector + rrf", () => {
  const items = [
    { id: "a", vec: normalizeVec(Float32Array.of(1, 0)) },
    { id: "b", vec: normalizeVec(Float32Array.of(1, 1)) },
    { id: "c", vec: normalizeVec(Float32Array.of(0, 1)) },
    { id: "d", vec: normalizeVec(Float32Array.of(1, 0, 0)) }, // dimension différente : ignoré
  ];
  const r = topKByVector(normalizeVec(Float32Array.of(1, 0.2)), items, 2);
  assert.deepEqual(r.map((x) => x.id), ["a", "b"]);
  const fused = rrf([[{ id: "x" }, { id: "y" }], [{ id: "y" }, { id: "z" }]]);
  assert.equal(fused[0].id, "y");
  assert.equal(fused.length, 3);
});

// ---- Base IndexedDB (fake-indexeddb) -------------------------------------------------

// "Embeddings" déterministes : sac de mots hashé en 32 dimensions.
const fakeEmbedder = async (texts) =>
  texts.map((t) => {
    const v = new Float32Array(32);
    for (const w of tokenize(t)) {
      let h = 0;
      for (const ch of w) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
      v[h % 32] += 1;
    }
    return normalizeVec(v);
  });

const DOC_A = "Le sourcing de la tarte aux pommes demande des pommes acides.\n\nLa pâte brisée se prépare avec du beurre froid.";
const DOC_B = "Les moteurs à combustion transforment le carburant en énergie mécanique.\n\nLe turbocompresseur augmente la pression d'admission.";

test("ragdb : collection BM25 seule — import, recherche, compteurs, suppression de document", async () => {
  const col = await db.createCollection("Cuisine");
  const seen = [];
  const d1 = await db.addDocument(col.id, { name: "tarte.md", text: DOC_A }, { chunkSize: 100, overlap: 0, onProgress: (a, b) => seen.push([a, b]) });
  await db.addDocument(col.id, { name: "moteur.md", text: DOC_B }, { chunkSize: 100, overlap: 0 });
  assert.ok(seen.length);

  let c = await db.getCollection(col.id);
  assert.equal(c.docCount, 2);
  assert.ok(c.chunkCount >= 4);

  const { results, warnings } = await db.search({ collectionIds: [col.id], query: "pâte beurre", topK: 3 });
  assert.deepEqual(warnings, []);
  assert.equal(results[0].docName, "tarte.md");
  assert.equal(results[0].mode, "bm25");
  assert.equal(results[0].collectionName, "Cuisine");

  await db.deleteDocument(d1);
  c = await db.getCollection(col.id);
  assert.equal(c.docCount, 1);
  assert.equal((await db.listDocuments(col.id)).length, 1);
  const after = await db.search({ collectionIds: [col.id], query: "pâte beurre", topK: 3 });
  assert.ok(after.results.every((r) => r.docName !== "tarte.md"), "cache invalidé après suppression");

  await db.deleteCollection(col.id);
  assert.equal(await db.getCollection(col.id), undefined);
  assert.deepEqual((await db.search({ collectionIds: [col.id], query: "x" })).results, []);
});

test("ragdb : collection avec embeddings => recherche hybride ; repli BM25 si l'embedder échoue", async () => {
  const col = await db.createCollection("Hybride", { providerId: "p1", model: "emb" });
  await db.addDocument(col.id, { name: "a", text: DOC_A }, { chunkSize: 100, overlap: 0, embedder: fakeEmbedder });
  await db.addDocument(col.id, { name: "b", text: DOC_B }, { chunkSize: 100, overlap: 0, embedder: fakeEmbedder });
  const c = await db.getCollection(col.id);
  assert.equal(c.embedding.dim, 32);

  const calls = [];
  const getEmbedder = async (cfg) => {
    calls.push(cfg);
    return fakeEmbedder;
  };
  const hybrid = await db.search({ collectionIds: [col.id], query: "turbocompresseur pression", topK: 2, getEmbedder });
  assert.equal(hybrid.results[0].docName, "b");
  assert.equal(hybrid.results[0].mode, "hybride");
  assert.deepEqual(calls[0], { providerId: "p1", model: "emb", dim: 32 });

  const failing = await db.search({
    collectionIds: [col.id],
    query: "turbocompresseur",
    topK: 2,
    getEmbedder: async () => {
      throw new Error("réseau coupé");
    },
  });
  assert.equal(failing.results[0].mode, "bm25");
  assert.match(failing.warnings[0], /réseau coupé/);
  await db.deleteCollection(col.id);
});

test("ragdb : réindexation d'une collection BM25 avec embeddings", async () => {
  const col = await db.createCollection("A réindexer");
  await db.addDocument(col.id, { name: "a", text: DOC_A }, { chunkSize: 100, overlap: 0 });
  const progress = [];
  await db.reindexEmbeddings(col.id, { providerId: "p", model: "m" }, fakeEmbedder, { batchSize: 2, onProgress: (a, b) => progress.push([a, b]) });
  const c = await db.getCollection(col.id);
  assert.deepEqual(c.embedding, { providerId: "p", model: "m", dim: 32 });
  assert.equal(progress.at(-1)[0], progress.at(-1)[1]);
  const r = await db.search({ collectionIds: [col.id], query: "pommes acides", getEmbedder: async () => fakeEmbedder });
  assert.equal(r.results[0].mode, "hybride");
  await db.deleteCollection(col.id);
});

test("ragdb : plusieurs collections fusionnées, texte vide refusé, collection absente", async () => {
  const a = await db.createCollection("Une");
  const b = await db.createCollection("Deux");
  await db.addDocument(a.id, { name: "a", text: DOC_A }, { chunkSize: 100, overlap: 0 });
  await db.addDocument(b.id, { name: "b", text: DOC_B }, { chunkSize: 100, overlap: 0 });
  const r = await db.search({ collectionIds: [a.id, b.id], query: "pommes moteurs", topK: 4 });
  assert.deepEqual(new Set(r.results.map((x) => x.collectionName)), new Set(["Une", "Deux"]));
  await assert.rejects(() => db.addDocument(a.id, { name: "vide", text: "   " }), /aucun texte/);
  await assert.rejects(() => db.addDocument("inconnue", { name: "x", text: "abc" }), /introuvable/);
  const names = (await db.listCollections()).map((c) => c.name);
  assert.deepEqual(names.filter((n) => ["Une", "Deux"].includes(n)), ["Deux", "Une"]);
  await db.deleteCollection(a.id);
  await db.deleteCollection(b.id);
});
