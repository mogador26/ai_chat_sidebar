// Feature 039 : export d'un tableau (lignes de cellules texte) en CSV, OpenDocument (.ods) ou Excel (.xlsx), sans
// bibliothèque. Les nombres deviennent des cellules numériques ; aucune formule n'est jamais créée.
import { zip, xmlEscape as esc } from "./docwriter.js";

/** Nombre lu dans une cellule (« 1 234,56 », « 12.5 », « -3 », « 42 % », « 1,2e3 ») ou null. */
export function parseNumber(s) {
  const t = String(s ?? "").trim().replace(/[\u00a0\u202f]/g, " ");
  const m = /^([+\-−]?)(\d{1,3}(?:[ .]\d{3})+|\d+)(?:([.,])(\d+))?(?:[eE]([+-]?\d+))?\s*(%?)$/.exec(t);
  if (!m) return null;
  let [, sign, int, sep, frac, exp, pct] = m;
  // « 1.234 » : séparateur de milliers (français) ; « 12.5 » : décimale
  if (/[ .]/.test(int)) {
    if (sep === "." && int.includes(".")) return null; // « 1.234.5 » ambigu
    int = int.replace(/[ .]/g, "");
  }
  let v = Number(`${int}${frac != null ? `.${frac}` : ""}${exp != null ? `e${exp}` : ""}`);
  if (!Number.isFinite(v)) return null;
  if (sign === "-" || sign === "−") v = -v;
  return { value: pct ? v / 100 : v, percent: !!pct };
}

const cellOf = (s) => {
  const text = String(s ?? "").replace(/\s+/g, " ").trim();
  const n = parseNumber(text);
  return n ? { text, num: n.value, percent: n.percent } : { text };
};
export const toCells = (rows) => rows.map((r) => r.map(cellOf));

/** CSV UTF-8 (BOM, séparateur « ; », décimale « , ») ; texte commençant par = + - @ préfixé d'une apostrophe. */
export function toCsv(rows) {
  const q = (c) => {
    let t = c.num != null ? (c.percent ? `${String(+(c.num * 100).toPrecision(15)).replace(".", ",")} %` : String(c.num).replace(".", ",")) : c.text;
    if (c.num == null && /^[=+\-@\t\r]/.test(t)) t = `'${t}`;
    return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return "\ufeff" + toCells(rows).map((r) => r.map(q).join(";")).join("\r\n") + "\r\n";
}

export function toOds(rows, { name = "Tableau" } = {}) {
  const cells = toCells(rows);
  const width = Math.max(1, ...cells.map((r) => r.length));
  const NS = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0" office:version="1.3"';
  const cell = (c, head) => {
    const style = head ? ' table:style-name="Head"' : c.percent ? ' table:style-name="Pct"' : "";
    return c.num != null
      ? `<table:table-cell${style} office:value-type="${c.percent ? "percentage" : "float"}" office:value="${c.num}"><text:p>${esc(c.text)}</text:p></table:table-cell>`
      : `<table:table-cell${style} office:value-type="string"><text:p>${esc(c.text)}</text:p></table:table-cell>`;
  };
  const body = cells.map((r, i) => `<table:table-row>${Array.from({ length: width }, (_, k) => (r[k] ? cell(r[k], i === 0) : "<table:table-cell/>")).join("")}</table:table-row>`).join("");
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS}><office:automatic-styles><number:percentage-style style:name="N1"><number:number number:decimal-places="0" number:min-integer-digits="1"/><number:text>%</number:text></number:percentage-style><style:style style:name="Head" style:family="table-cell"><style:text-properties fo:font-weight="bold"/></style:style><style:style style:name="Pct" style:family="table-cell" style:data-style-name="N1"/></office:automatic-styles><office:body><office:spreadsheet><table:table table:name="${esc(name.slice(0, 31))}"><table:table-column table:number-columns-repeated="${width}"/>${body}</table:table></office:spreadsheet></office:body></office:document-content>`;
  return zip([
    ["mimetype", "application/vnd.oasis.opendocument.spreadsheet"],
    ["META-INF/manifest.xml", `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>`],
    ["content.xml", content],
  ]);
}

const colName = (i) => {
  let s = "";
  for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
};

export function toXlsx(rows, { name = "Tableau" } = {}) {
  const cells = toCells(rows);
  const sheetName = esc(name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Tableau");
  const sheetRows = cells
    .map((r, i) => {
      const cs = r
        .map((c, k) => {
          const ref = `${colName(k)}${i + 1}`;
          const s = i === 0 ? ' s="1"' : c.percent ? ' s="2"' : "";
          return c.num != null ? `<c r="${ref}"${s}><v>${c.num}</v></c>` : `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(c.text)}</t></is></c>`;
        })
        .join("");
      return `<row r="${i + 1}">${cs}</row>`;
    })
    .join("");
  const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  return zip([
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${R}"><sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`],
    ["xl/worksheets/sheet1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`],
  ]);
}

/** Lignes d'un tableau HTML rendu (texte des cellules). */
export const rowsFromTable = (table) => [...table.querySelectorAll("tr")].map((tr) => [...tr.querySelectorAll("th,td")].map((c) => c.textContent));

export const SHEET_TYPES = {
  csv: { label: "CSV", mime: "text/csv;charset=utf-8", make: (rows) => new TextEncoder().encode(toCsv(rows)) },
  ods: { label: "ODS", mime: "application/vnd.oasis.opendocument.spreadsheet", make: toOds },
  xlsx: { label: "XLSX", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", make: toXlsx },
};
