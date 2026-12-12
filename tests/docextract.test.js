// Extraction PDF / DOCX / ODT / PPTX / ODP pour la base documentaire, pages des extraits, copie conforme de pdf.js.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { JSDOM } from "jsdom";
import { extractDocument, openZip, isExtractable, ExtractError } from "../lib/docextract.js";
import { pagesOf } from "../lib/ragdb.js";
import { chunkText } from "../lib/rag.js";

globalThis.DOMParser = new JSDOM("").window.DOMParser;
const fixture = (n) => new Uint8Array(fs.readFileSync(new URL(`./fixtures/${n}`, import.meta.url)));
// Dans Node, pdf.js s'utilise dans sa version « legacy » ; l'extension charge vendor/pdfjs (même version).
const loadPdfjs = async () => {
  const m = await import("pdfjs-dist/legacy/build/pdf.mjs");
  m.GlobalWorkerOptions.workerSrc = new URL("../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs", import.meta.url).href;
  return m;
};
const ex = (name, file = name) => extractDocument({ name, bytes: fixture(file) }, { loadPdfjs });

test("PDF : texte par page avec marqueurs de page", async () => {
  const r = await ex("guide.pdf", "doc.pdf");
  assert.equal(r.note, "PDF : 2 page(s)");
  assert.equal(r.text, "[p. 1]\nGuide de maintenance\nLe turbocompresseur augmente la pression d'admission.\n\n[p. 2]\nChapitre 2 : freinage\nLes plaquettes de frein s'usent avec le temps : contrôle tous les 20 000 km.");
  await assert.rejects(ex("scan.pdf"), /PDF sans texte \(document scanné \?\)/);
  await assert.rejects(extractDocument({ name: "x.pdf", bytes: new TextEncoder().encode("pas un pdf") }, { loadPdfjs }), /n'est pas un PDF/);
});

test("DOCX : paragraphes, mise en forme fusionnée, tableaux, sauts de ligne et tabulations", async () => {
  const r = await ex("doc.docx");
  assert.equal(r.text, "Procédure de congés\nLes demandes se font un mois à l'avance.\nType | Durée\nRTT | 12 jours\nLigne 1\nLigne 2 fin");
});

test("ODT : titres, espaces multiples, listes, tableaux ; notes ignorées", async () => {
  const r = await ex("doc.odt");
  assert.equal(r.text, "Note de service\nRéunion mardi 10 h\nsalle B\nPoint budget\nA | B\nAvec note");
});

test("PPTX et ODP : diapositives dans l'ordre numérique, marqueurs de page", async () => {
  assert.equal((await ex("doc.pptx")).text, "[p. 1]\nPlan stratégique\n\n[p. 2]\nObjectifs 2027\nRéduire les délais\n\n[p. 3]\nConclusion\nMerci");
  assert.equal((await ex("doc.odp")).text, "[p. 1]\nBienvenue\n\n[p. 2]\nCalendrier\nJanvier");
});

test("formats refusés avec un message clair", async () => {
  await assert.rejects(ex("vieux.doc", "ancien.doc"), /ancien format Office/);
  await assert.rejects(extractDocument({ name: "x.docx", bytes: new Uint8Array(100) }, { loadPdfjs }), ExtractError);
  // ZIP chiffré (indicateur de chiffrement)
  const z = fixture("doc.docx").slice();
  const dv = new DataView(z.buffer);
  for (let i = 0; i < z.length - 4; i++) if (dv.getUint32(i, true) === 0x02014b50) dv.setUint16(i + 8, dv.getUint16(i + 8, true) | 1, true);
  await assert.rejects(extractDocument({ name: "x.docx", bytes: z }, { loadPdfjs }), /protégé par mot de passe/);
  assert.equal(isExtractable("a.PDF"), true);
  assert.equal(isExtractable("a.doc"), false);
  assert.deepEqual(openZip(fixture("doc.docx")).names.sort(), ["[Content_Types].xml", "word/document.xml"]);
});

test("tableurs XLSX et ODS : une section par feuille, lignes « | », valeurs calculées, lignes vides ignorées (feature 018)", async () => {
  const expected = [
    "## Feuille : Tarifs",
    "Pièce | Prix HT | Stock | En promo",
    "Plaquettes de frein | 42.5 | 12 | VRAI | 51",
    "Disque de frein | 89 | 3 | FAUX",
    "",
    "## Feuille : Fournisseurs",
    "Nom | Ville",
    "Garage Martin | Lyon",
    "Ligne après des lignes vides",
  ].join("\n");
  const x = await ex("doc.xlsx");
  assert.equal(x.text, expected);
  assert.equal(x.note, "2 feuille(s), 6 ligne(s)");
  const o = await ex("doc.ods");
  assert.equal(o.text.replace("42,5", "42.5").replace(/VRAI|TRUE/, "VRAI").replace(/FAUX|FALSE/, "FAUX"), expected);
  assert.equal(o.note, "2 feuille(s), 6 ligne(s)");
  await assert.rejects(ex("ancien.xls"), /ancien format Office/);
  assert.equal(isExtractable("budget.XLSX"), true);
  assert.equal(isExtractable("budget.ods"), true);
  assert.equal(isExtractable("budget.xls"), false);
});

test("tableurs : cellules et lignes répétées (ODS) plafonnées, colonnes alignées sur la référence (XLSX)", async () => {
  const { sheetRowsFromXlsx, sheetRowsFromOds } = await import("../lib/docextract.js");
  const parse = (s) => new globalThis.DOMParser().parseFromString(s, "application/xml");
  const xl = parse('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>a</t></is></c><c r="C1"><v>3</v></c></row><row r="2"><c r="B2" t="str"><v>x</v></c></row></sheetData></worksheet>');
  assert.deepEqual(sheetRowsFromXlsx(xl, []).rows, ["a |  | 3", " | x"]);
  const od = parse(
    '<t:table xmlns:t="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:x="urn:oasis:names:tc:opendocument:xmlns:text:1.0" t:name="F">' +
      '<t:table-row t:number-rows-repeated="3"><t:table-cell t:number-columns-repeated="2"><x:p>v</x:p></t:table-cell><t:table-cell t:number-columns-repeated="16380"/></t:table-row>' +
      '<t:table-row t:number-rows-repeated="1048570"><t:table-cell t:number-columns-repeated="16384"/></t:table-row></t:table>'
  );
  const r = sheetRowsFromOds(od.documentElement, { maxRows: 2 });
  assert.deepEqual(r.rows, ["v | v", "v | v"]);
  assert.equal(r.truncated, true);
});

test("EPUB : ordre de lecture (spine), titres de chapitres, scripts ignorés, DRM refusé (feature 026)", async () => {
  const e = await ex("livre.epub");
  assert.equal(
    e.text,
    "# Le Guide du freinage\n\n## Les plaquettes\nLes plaquettes de frein s’usent : contrôle tous les 20 000 km.\nSecond paragraphe.\n\n## Les disques\nUn disque voilé provoque des vibrations."
  );
  assert.equal(e.note, "2 chapitre(s)");
  await assert.rejects(ex("protege.epub"), /protégé \(DRM\)/);
  assert.equal(isExtractable("roman.EPUB"), true);
});

test("pages des extraits indexés (citations)", () => {
  const text = "[p. 1]\n" + "a ".repeat(400) + "\n\n[p. 2]\n" + "b ".repeat(400) + "\n\n[p. 3]\n" + "c ".repeat(50);
  const pieces = chunkText(text, { size: 500, overlap: 0 });
  const pages = pagesOf(pieces);
  assert.equal(pages[0], 1);
  assert.equal(pages.at(-1) >= 2, true);
  assert.deepEqual(pagesOf(["sans page", "toujours rien"]), [null, null]);
});

test("vendor/pdfjs est une copie conforme de pdfjs-dist (version épinglée)", () => {
  const h = (p) => crypto.createHash("sha256").update(fs.readFileSync(new URL(p, import.meta.url))).digest("hex");
  for (const f of ["pdf.min.mjs", "pdf.worker.min.mjs"]) assert.equal(h(`../vendor/pdfjs/${f}`), h(`../node_modules/pdfjs-dist/build/${f}`), f);
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url)));
  assert.match(pkg.devDependencies["pdfjs-dist"], /^\d+\.\d+\.\d+$/, "version épinglée");
});
