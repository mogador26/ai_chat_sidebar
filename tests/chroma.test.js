// Import ChromaDB : base chroma.sqlite3 réelle (générée avec chromadb 1.5.9) et exports JSON.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { isSqliteBuffer, readChromaSqlite, parseChromaJson, chromaToDocuments, ChromaFormatError } from "../lib/chroma.js";

const fixture = (n) => new URL(`./fixtures/${n}`, import.meta.url);
const db = () => new Uint8Array(fs.readFileSync(fixture("chroma.sqlite3")));

test("chroma.sqlite3 : collections, textes (dont débordement de pages), métadonnées typées", () => {
  assert.equal(isSqliteBuffer(db()), true);
  assert.equal(isSqliteBuffer(new Uint8Array(200)), false);
  const { collections, warnings } = readChromaSqlite(db());
  assert.deepEqual(collections.map((c) => [c.name, c.records.length]).sort(), [["manuels", 180], ["notes", 2]]);
  assert.deepEqual(warnings, []);
  const manuels = collections.find((c) => c.name === "manuels");
  const r0 = manuels.records.find((r) => r.id === "id0");
  assert.equal(r0.text, "[moteur.md #0] Section 0 de moteur.md : contenu accentué éàù et émoji 🚗, valeur " + r0.text.match(/valeur ([\d.]+)\./)[1] + ".");
  assert.deepEqual({ ...r0.metadata }, { source: "moteur.md", chunk_index: 0, pages: 1.5, ok: true });
  // enregistrement de ~7,5 ko : stocké sur des pages de débordement
  const big = manuels.records.find((r) => r.id === "id3");
  assert.ok(big.text.length > 7000 && big.text.endsWith("échappement. "), big.text.length);
  assert.ok(!Object.keys(r0.metadata).some((k) => k.startsWith("chroma:")));
});

test("chroma.sqlite3 : regroupement en un document par source, ordre des morceaux, noms uniques", () => {
  const { collections } = readChromaSqlite(db());
  const docs = chromaToDocuments(collections.find((c) => c.name === "manuels"));
  assert.deepEqual(docs.map((d) => [d.name, d.records]).sort(), [["manuels › freins.md", 60], ["manuels › moteur.md", 60], ["manuels › suspension.html", 60]]);
  const moteur = docs.find((d) => d.name.endsWith("moteur.md"));
  const order = [...moteur.text.matchAll(/\[moteur\.md #(\d+)\]/g)].map((m) => +m[1]);
  assert.deepEqual(order, [...Array(60).keys()]);
  // sans source : un document nommé d'après la collection
  const notes = chromaToDocuments(collections.find((c) => c.name === "notes"));
  assert.deepEqual(notes.map((d) => [d.name, d.records]), [["notes", 2]]);
  // l'ordre suit chunk_index même si l'ordre d'insertion diffère ; doublons de nom numérotés
  const d = chromaToDocuments({ name: "c", records: [
    { id: "1", text: "B", metadata: { source: "/a/x.md", chunk: 2 } },
    { id: "2", text: "A", metadata: { source: "/a/x.md", chunk: 1 } },
    { id: "3", text: "Z", metadata: { source: "/b/x.md" } },
  ] });
  assert.deepEqual(d.map((x) => [x.name, x.text]), [["c › x.md", "A\n\nB"], ["c › x.md (2)", "Z"]]);
});

test("export JSON : get(), query() imbriqué, liste d'objets, JSON Lines, contenu non Chroma ignoré", () => {
  const fromFile = parseChromaJson(fs.readFileSync(fixture("chroma-export-get.json"), "utf8"));
  assert.equal(fromFile.collections.length, 1);
  assert.equal(fromFile.collections[0].records.length, 180);
  assert.equal(fromFile.collections[0].records[0].metadata.source, "moteur.md");

  const q = parseChromaJson(JSON.stringify({ ids: [["a", "b"]], documents: [["Un", "Deux"]], metadatas: [[{ source: "s" }, null]], distances: [[0.1, 0.2]] }));
  assert.deepEqual(q.collections[0].records.map((r) => [r.id, r.text]), [["a", "Un"], ["b", "Deux"]]);

  const rows = parseChromaJson(JSON.stringify([{ id: "1", document: "T1", metadata: { source: "x" } }, { id: "2", document: "T2", collection: "autre" }]));
  assert.deepEqual(rows.collections.map((c) => [c.name, c.records.length]), [["", 1], ["autre", 1]]);

  const jsonl = parseChromaJson('{"id":"1","document":"Ligne un","metadata":{"source":"a"}}\n{"id":"2","document":"Ligne deux","metadata":{}}\n');
  assert.deepEqual(jsonl.collections[0].records.map((r) => r.text), ["Ligne un", "Ligne deux"]);

  const named = parseChromaJson(JSON.stringify({ collection: "ma_coll", documents: ["x"], ids: ["1"] }));
  assert.equal(named.collections[0].name, "ma_coll");

  for (const other of ['{"nom":"dupont","age":3}', "[1,2,3]", '[{"text":"juste du texte"}]', "pas du json", "", "[]", '{"documents":[]}']) {
    assert.equal(parseChromaJson(other), null, other);
  }
});

test("erreurs lisibles : pas du SQLite, SQLite sans tables Chroma, fichier tronqué", () => {
  assert.throws(() => readChromaSqlite(new Uint8Array(500)), ChromaFormatError);
  const truncated = db().slice(0, 100 * 1024);
  assert.throws(() => readChromaSqlite(truncated), ChromaFormatError);
});

test("SQLite sans tables Chroma : message explicite", () => {
  assert.throws(() => readChromaSqlite(new Uint8Array(fs.readFileSync(fixture("autre.sqlite3")))), /tables de Chroma/);
});
