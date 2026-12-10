// Extraction du texte des PDF et documents bureautiques (DOCX, ODT, PPTX, ODP) pour la base documentaire.
//  - PDF : pdf.js (Mozilla, Apache-2.0), embarqué tel quel dans vendor/pdfjs/ et chargé seulement à la demande.
//  - Formats Office / OpenDocument : archives ZIP de XML, lues avec les API du navigateur (DecompressionStream,
//    DOMParser), sans bibliothèque.
// Chaque page de PDF (ou diapositive) commence par un marqueur « [p. N] » : il permet d'attribuer une page
// à chaque extrait indexé (voir ragdb.pagesOf), utilisée par les citations.

export const OFFICE_EXT = /\.(docx|odt|pptx|odp)$/i;
export const PDF_EXT = /\.pdf$/i;
export const LEGACY_EXT = /\.(doc|ppt|xls|xlsx|ods|rtf|pages|key|numbers)$/i;
export const isExtractable = (name) => PDF_EXT.test(name) || OFFICE_EXT.test(name);

const MAX_ENTRY = 60 * 1024 * 1024; // taille décompressée maximale d'un fichier de l'archive (protection « zip bomb »)
const MAX_PAGES = 2000;

export class ExtractError extends Error {
  constructor(message) {
    super(message);
    this.name = "ExtractError";
  }
}

const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const startsWith = (u, magic) => magic.every((b, i) => u[i] === b);

// ---- ZIP (lecture du répertoire central) -------------------------------------------------------------

async function inflateRaw(bytes) {
  const ds = new DecompressionStream("deflate-raw");
  const reader = new Blob([bytes]).stream().pipeThrough(ds).getReader();
  const parts = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_ENTRY) {
      reader.cancel().catch(() => {});
      throw new ExtractError("fichier de l'archive trop volumineux une fois décompressé.");
    }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Ouvre une archive ZIP : { names: string[], read(name) → Promise<string|null> } (texte UTF-8). */
export function openZip(buf) {
  const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  let eocd = -1;
  for (let i = u.length - 22; i >= Math.max(0, u.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ExtractError("fichier endommagé ou n'étant pas un document Office / OpenDocument.");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const entries = new Map();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (p + 46 > u.length || dv.getUint32(p, true) !== 0x02014b50) throw new ExtractError("archive du document endommagée.");
    const flags = dv.getUint16(p + 8, true);
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true);
    const xlen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(u.subarray(p + 46, p + 46 + nlen));
    entries.set(name, { flags, method, csize, usize, local });
    p += 46 + nlen + xlen + clen;
  }
  return {
    names: [...entries.keys()],
    async read(name) {
      const e = entries.get(name);
      if (!e) return null;
      if (e.flags & 1) throw new ExtractError("document protégé par mot de passe.");
      if (e.usize > MAX_ENTRY) throw new ExtractError("fichier de l'archive trop volumineux une fois décompressé.");
      if (dv.getUint32(e.local, true) !== 0x04034b50) throw new ExtractError("archive du document endommagée.");
      const start = e.local + 30 + dv.getUint16(e.local + 26, true) + dv.getUint16(e.local + 28, true);
      const data = u.subarray(start, start + e.csize);
      let raw;
      if (e.method === 0) raw = data;
      else if (e.method === 8) raw = await inflateRaw(data);
      else throw new ExtractError(`méthode de compression non prise en charge (${e.method}).`);
      return dec.decode(raw);
    },
  };
}

// ---- XML ---------------------------------------------------------------------------------------------

function parseXml(text) {
  const Parser = globalThis.DOMParser;
  if (!Parser) throw new ExtractError("DOMParser indisponible.");
  const doc = new Parser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new ExtractError("contenu XML du document illisible.");
  return doc;
}

const local = (n) => n.localName || n.nodeName.replace(/^.*:/, "");
const tidy = (lines) =>
  lines
    .map((l) => l.replace(/[ \t ]+/g, " ").trim())
    .filter((l, i, a) => l || (i > 0 && a[i - 1]))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Texte d'un paragraphe Word / PowerPoint (w:p, a:p). */
function ooxmlParagraph(p) {
  let s = "";
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType !== 1) continue;
      const name = local(c);
      if (name === "t") s += c.textContent;
      else if (name === "tab") s += "\t";
      else if (name === "br" || name === "cr") s += "\n";
      else if (name === "p") continue; // paragraphe imbriqué (zone de texte) : traité séparément
      else walk(c);
    }
  };
  walk(p);
  return s;
}

function docxText(xml) {
  const doc = parseXml(xml);
  const lines = [];
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType !== 1) continue;
      const name = local(c);
      if (name === "p") {
        lines.push(ooxmlParagraph(c));
        walk(c); // zones de texte imbriquées
      } else if (name === "tr") {
        const cells = [...c.childNodes].filter((x) => x.nodeType === 1 && local(x) === "tc");
        lines.push(cells.map((tc) => [...tc.getElementsByTagNameNS("*", "p")].map(ooxmlParagraph).join(" ").trim()).join(" | "));
      } else walk(c);
    }
  };
  walk(doc.documentElement);
  return tidy(lines);
}

/** Texte OpenDocument (text:p, text:h, espaces text:s, tabulations, sauts de ligne). */
function odfText(node) {
  const lines = [];
  const inline = (n) => {
    let s = "";
    for (const c of n.childNodes) {
      if (c.nodeType === 3) s += c.data;
      else if (c.nodeType === 1) {
        const name = local(c);
        if (name === "s") s += " ".repeat(Math.max(1, parseInt(c.getAttribute("text:c") || c.getAttributeNS?.("*", "c") || "1", 10) || 1));
        else if (name === "tab") s += "\t";
        else if (name === "line-break") s += "\n";
        else if (name === "note" || name === "annotation") continue;
        else s += inline(c);
      }
    }
    return s;
  };
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType !== 1) continue;
      const name = local(c);
      if (name === "p" || name === "h") lines.push(inline(c));
      else if (name === "table-row") {
        const cells = [...c.childNodes].filter((x) => x.nodeType === 1 && local(x) === "table-cell");
        lines.push(cells.map((tc) => [...tc.getElementsByTagNameNS("*", "p")].map(inline).join(" ").trim()).join(" | "));
      } else walk(c);
    }
  };
  walk(node);
  return tidy(lines);
}

async function extractDocx(zip) {
  const xml = await zip.read("word/document.xml");
  if (xml == null) throw new ExtractError("document Word sans contenu (word/document.xml absent).");
  return docxText(xml);
}

async function extractPptx(zip) {
  const slides = zip.names
    .map((n) => n.match(/^ppt\/slides\/slide(\d+)\.xml$/))
    .filter(Boolean)
    .sort((a, b) => +a[1] - +b[1]);
  if (!slides.length) throw new ExtractError("présentation sans diapositive.");
  const out = [];
  for (const [i, m] of slides.entries()) {
    const doc = parseXml(await zip.read(m[0]));
    const paras = [...doc.getElementsByTagNameNS("*", "p")].filter((p) => p.namespaceURI?.includes("drawingml")).map(ooxmlParagraph);
    out.push(`[p. ${i + 1}]\n${tidy(paras)}`);
  }
  return out.join("\n\n");
}

async function extractOdf(zip, name) {
  const xml = await zip.read("content.xml");
  if (xml == null) throw new ExtractError("document OpenDocument sans contenu (content.xml absent).");
  const doc = parseXml(xml);
  if (/\.odp$/i.test(name)) {
    const pages = [...doc.getElementsByTagNameNS("*", "page")].filter((p) => p.namespaceURI?.includes("drawing"));
    if (!pages.length) throw new ExtractError("présentation sans diapositive.");
    return pages.map((p, i) => `[p. ${i + 1}]\n${odfText(p)}`).join("\n\n");
  }
  const body = doc.getElementsByTagNameNS("*", "body")[0] ?? doc.documentElement;
  return odfText(body);
}

// ---- PDF ---------------------------------------------------------------------------------------------

/** Texte d'une page à partir des éléments de pdf.js (sauts de ligne d'après hasEOL et la position verticale). */
function pdfPageText(items) {
  let s = "";
  let lastY = null;
  for (const it of items) {
    if (typeof it.str !== "string") continue;
    const y = it.transform?.[5];
    if (lastY != null && y != null && Math.abs(y - lastY) > 2 && !s.endsWith("\n")) s += "\n";
    s += it.str;
    if (it.hasEOL) s += "\n";
    if (y != null) lastY = y;
  }
  return tidy(s.split("\n"));
}

/**
 * @param {Uint8Array} bytes
 * @param {object} pdfjs  module pdf.js (getDocument, GlobalWorkerOptions)
 */
export async function extractPdf(bytes, pdfjs, { onProgress } = {}) {
  const task = pdfjs.getDocument({ data: bytes, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    await task.destroy?.().catch?.(() => {});
    if (e?.name === "PasswordException") throw new ExtractError("PDF protégé par mot de passe : retirez la protection puis réimportez-le.");
    throw new ExtractError("PDF illisible ou endommagé.");
  }
  try {
    const n = Math.min(doc.numPages, MAX_PAGES);
    const pages = [];
    let chars = 0;
    for (let i = 1; i <= n; i++) {
      const page = await doc.getPage(i);
      const t = pdfPageText((await page.getTextContent()).items);
      page.cleanup?.();
      chars += t.length;
      pages.push(`[p. ${i}]\n${t}`);
      onProgress?.(i, n);
    }
    if (chars < 20) throw new ExtractError("PDF sans texte (document scanné ?) : la reconnaissance de caractères n'est pas prise en charge.");
    const note = doc.numPages > MAX_PAGES ? ` (${MAX_PAGES} premières pages sur ${doc.numPages})` : "";
    return { text: pages.join("\n\n"), pages: n, note };
  } finally {
    await task.destroy?.();
  }
}

// ---- Point d'entrée ----------------------------------------------------------------------------------

/**
 * @param {{name:string, bytes:Uint8Array}} file
 * @param {{loadPdfjs:()=>Promise<object>, onProgress?:Function}} deps
 * @returns {Promise<{text:string, note:string}>}
 */
export async function extractDocument({ name, bytes }, { loadPdfjs, onProgress } = {}) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (startsWith(u, OLE_MAGIC)) {
    throw new ExtractError("ancien format Office (.doc, .ppt, .xls) ou document chiffré : enregistrez-le en .docx, .odt, .pptx ou PDF.");
  }
  if (PDF_EXT.test(name)) {
    if (!startsWith(u, [0x25, 0x50, 0x44, 0x46])) throw new ExtractError("ce fichier n'est pas un PDF.");
    const r = await extractPdf(u, await loadPdfjs(), { onProgress });
    return { text: r.text, note: `PDF : ${r.pages} page(s)${r.note}` };
  }
  if (!OFFICE_EXT.test(name)) throw new ExtractError("format non pris en charge.");
  const zip = openZip(u);
  let text;
  if (/\.docx$/i.test(name)) text = await extractDocx(zip);
  else if (/\.pptx$/i.test(name)) text = await extractPptx(zip);
  else text = await extractOdf(zip, name);
  if (!text.replace(/\[p\. \d+\]/g, "").trim()) throw new ExtractError("document sans texte.");
  return { text, note: "" };
}
