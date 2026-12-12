// Features 024 et 026 : lecture partagée des fichiers, sélection des fichiers d'un dossier.
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { selectFolderFiles, readFileText, isReadable, MAX_FOLDER_FILES } from "../lib/fileread.js";

globalThis.DOMParser ??= new JSDOM("").window.DOMParser;
const f = (rel, size = 10, content = "texte") => ({ name: rel.split("/").pop(), webkitRelativePath: rel, size, text: async () => content, arrayBuffer: async () => new TextEncoder().encode(content).buffer });

test("dossier : chemins relatifs, cachés / node_modules / .git / formats non lus écartés, plafonds", () => {
  const { files, skipped, error } = selectFolderFiles([
    f("docs/rapports/2026/bilan.pdf"),
    f("docs/notes.md"),
    f("docs/.cache/x.md"),
    f("docs/node_modules/pkg/readme.md"),
    f("docs/.git/config"),
    f("docs/photo.png"),
    f("docs/.DS_Store"),
    f("docs/livre.epub"),
  ]);
  assert.equal(error, null);
  assert.deepEqual(files.map((x) => x.name), ["rapports/2026/bilan.pdf", "notes.md", "livre.epub"]);
  assert.equal(skipped, 5);
  const many = selectFolderFiles(Array.from({ length: MAX_FOLDER_FILES + 1 }, (_, i) => f(`d/${i}.txt`)));
  assert.match(many.error, /trop de fichiers/);
  assert.deepEqual(many.files, []);
  assert.match(selectFolderFiles([f("d/a.txt", 600 * 1024 * 1024)]).error, /trop volumineux/);
});

test("lecture : texte, HTML sans scripts, formats refusés, fichiers trop gros", async () => {
  assert.equal((await readFileText(f("a/n.md", 5, "# Titre"))).text, "# Titre");
  const h = await readFileText(f("p.html", 50, "<p>Bonjour</p><script>alert(1)</script><p>monde</p>"));
  assert.match(h.text, /Bonjour\n+monde/);
  assert.ok(!h.text.includes("alert"));
  await assert.rejects(readFileText(f("vieux.doc")), /anciens formats/);
  await assert.rejects(readFileText(f("img.png")), /non supporté/);
  await assert.rejects(readFileText(f("gros.txt", 30 * 1024 * 1024)), /trop volumineux/);
  assert.equal(isReadable("x.EPUB"), true);
  assert.equal(isReadable("x.png"), false);
});
