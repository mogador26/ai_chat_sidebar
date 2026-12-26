// Feature 039 : tableaux vers tableur (CSV, ODS, XLSX).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { JSDOM } from "jsdom";
import { parseNumber, toCsv, toOds, toXlsx, rowsFromTable } from "../lib/sheetwriter.js";
import { extractDocument, openZip } from "../lib/docextract.js";

globalThis.DOMParser ??= new JSDOM("").window.DOMParser;

const ROWS = [
  ["Pièce", "Prix", "Remise", "Note"],
  ["Plaquettes", "1 234,56", "10 %", "=SOMME(A1)"],
  ["Disques", "12.5", "-3", "« ok » ; \"oui\""],
];

test("nombres : formats français et anglais, pourcentages ; textes laissés tels quels", () => {
  assert.deepEqual(parseNumber("1 234,56"), { value: 1234.56, percent: false });
  assert.deepEqual(parseNumber("1.234"), { value: 1234, percent: false });
  assert.deepEqual(parseNumber("12.5"), { value: 12.5, percent: false });
  assert.deepEqual(parseNumber("42 %"), { value: 0.42, percent: true });
  assert.deepEqual(parseNumber("−3"), { value: -3, percent: false });
  for (const s of ["", "abc", "12 €", "2026-12-26", "1.234.5", "v1.2"]) assert.equal(parseNumber(s), null, s);
});

test("CSV : BOM, « ; », décimales françaises, guillemets, formules neutralisées", () => {
  const csv = toCsv(ROWS);
  assert.ok(csv.startsWith("\ufeffPièce;Prix;Remise;Note\r\n"));
  assert.match(csv, /Plaquettes;1234,56;10 %;'=SOMME\(A1\)/);
  assert.match(csv, /Disques;12,5;-3;"« ok » ; ""oui"""/);
});

let soffice = null;
try {
  soffice = execFileSync("sh", ["-c", "command -v soffice || command -v libreoffice"], { encoding: "utf8" }).trim();
} catch {
  /* absent (CI) */
}

for (const [ext, make] of [["ods", toOds], ["xlsx", toXlsx]]) {
  test(`${ext} : archive valide, relue par l'extracteur (et LibreOffice s'il est installé)`, async () => {
    const bytes = make(ROWS, { name: "Devis freins" });
    if (ext === "ods") assert.equal(openZip(bytes).names[0], "mimetype");
    const { text } = await extractDocument({ name: `t.${ext}`, bytes });
    for (const s of ["Pièce", "Plaquettes", "Disques", "=SOMME(A1)"]) assert.ok(text.includes(s), `${s} absent de\n${text}`);
    if (soffice) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sheet-"));
      fs.writeFileSync(path.join(dir, `t.${ext}`), bytes);
      execFileSync(soffice, ["--headless", "--convert-to", "csv:Text - txt - csv (StarCalc):59,34,76,1,,0,false,true,false,false,false", "--outdir", dir, path.join(dir, `t.${ext}`)], { stdio: "ignore", timeout: 120000 });
      const out = fs.readFileSync(path.join(dir, "t.csv"), "utf8");
      assert.match(out, /Plaquettes;1234[.,]56;/, `valeur numérique conservée :\n${out}`);
      assert.match(out, /=SOMME\(A1\)/, "texte, pas une formule");
    }
  });
}

test("tableau HTML rendu → lignes", () => {
  const doc = new JSDOM("<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td><strong>x</strong> y</td></tr></tbody></table>").window.document;
  assert.deepEqual(rowsFromTable(doc.querySelector("table")), [["a", "b"], ["1", "x y"]]);
});
