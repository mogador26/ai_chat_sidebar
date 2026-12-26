// Feature 032 : export d'une réponse ou d'une conversation en document OpenDocument (.odt) ou Word (.docx), sans
// bibliothèque : Markdown simplifié → blocs → XML → archive ZIP (méthode « stockée », CRC-32).

// ---- Markdown simplifié → blocs ----

/** Éléments en ligne : gras, italique, code, liens. */
export function parseInline(s) {
  const out = [];
  const re = /(\*\*|__)(.+?)\1|(\*|_)(?!\s)(.+?)\3|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
  let pos = 0;
  for (const m of String(s).matchAll(re)) {
    if (m.index > pos) out.push({ text: s.slice(pos, m.index) });
    if (m[2] !== undefined) out.push(...parseInline(m[2]).map((x) => ({ ...x, b: true })));
    else if (m[4] !== undefined) out.push(...parseInline(m[4]).map((x) => ({ ...x, i: true })));
    else if (m[5] !== undefined) out.push({ text: m[5], code: true });
    else out.push({ text: m[6], href: m[7] });
    pos = m.index + m[0].length;
  }
  if (pos < s.length) out.push({ text: s.slice(pos) });
  return out.filter((x) => x.text);
}

const cells = (line) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => parseInline(c.trim()));

export function parseMarkdown(md) {
  const lines = String(md ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let para = [];
  const flush = () => {
    if (para.length) blocks.push({ type: "p", inlines: parseInline(para.join(" ")) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if (/^\s*```/.test(line)) {
      flush();
      const code = [];
      while (++i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i]);
      blocks.push({ type: "code", text: code.join("\n") });
    } else if ((m = /^(#{1,6})\s+(.*)$/.exec(line))) {
      flush();
      blocks.push({ type: "h", level: Math.min(3, m[1].length), inlines: parseInline(m[2].trim()) });
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      blocks.push({ type: "hr" });
    } else if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? "")) {
      flush();
      const rows = [cells(line)];
      i++;
      while (i + 1 < lines.length && /^\s*\|.*\|\s*$/.test(lines[i + 1])) rows.push(cells(lines[++i]));
      blocks.push({ type: "table", rows });
    } else if ((m = /^\s*(?:[-*+]|(\d+)[.)])\s+(.*)$/.exec(line))) {
      flush();
      const ordered = m[1] !== undefined;
      const items = [parseInline(m[2])];
      while (i + 1 < lines.length && (m = /^\s*(?:[-*+]|(\d+)[.)])\s+(.*)$/.exec(lines[i + 1])) && (m[1] !== undefined) === ordered) {
        items.push(parseInline(m[2]));
        i++;
      }
      blocks.push({ type: ordered ? "ol" : "ul", items });
    } else if ((m = /^\s*>\s?(.*)$/.exec(line))) {
      flush();
      const q = [m[1]];
      while (i + 1 < lines.length && (m = /^\s*>\s?(.*)$/.exec(lines[i + 1]))) q.push(m[1]), i++;
      blocks.push({ type: "quote", inlines: parseInline(q.join(" ")) });
    } else if (!line.trim()) flush();
    else para.push(line.trim());
  }
  flush();
  return blocks;
}

/** Blocs d'une conversation (version courante) : « Vous » / « Assistant », sources citées. */
export function conversationBlocks(conv) {
  const blocks = [{ type: "p", inlines: [{ text: `${new Date(conv.createdAt ?? conv.updatedAt ?? Date.now()).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })}${conv.model ? ` · modèle ${conv.model}` : ""}`, i: true }] }];
  for (const m of conv.messages ?? []) {
    if (m.role === "user") {
      blocks.push({ type: "h", level: 2, inlines: [{ text: "Vous" }] }, ...parseMarkdown(m.display ?? m.content));
      if (m.attachments?.length) blocks.push({ type: "quote", inlines: [{ text: `Fichiers joints : ${m.attachments.map((a) => a.name).join(", ")}` }] });
      if (m.context) blocks.push({ type: "quote", inlines: [{ text: `Contexte joint : « ${m.context.title} »${m.context.url ? ` — ${m.context.url}` : ""}` }] });
    } else if (m.role === "assistant" && m.content) {
      blocks.push({ type: "h", level: 2, inlines: [{ text: `Assistant${m.model ? ` (${m.model})` : ""}` }] }, ...answerBlocks(m));
    }
  }
  return blocks;
}

export function answerBlocks(m) {
  const blocks = parseMarkdown(m.content);
  if (m.sources?.length)
    blocks.push(
      { type: "p", inlines: [{ text: "Sources", b: true }] },
      { type: "ol", items: m.sources.map((s) => [{ text: `${s.docName ?? "source"}${s.page ? `, p. ${s.page}` : ""}` }, ...(s.url ? [{ text: " — " }, { text: s.url, href: s.url }] : [])]) }
    );
  return blocks;
}

// ---- XML ----

export const xmlEscape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const esc = xmlEscape;

// DOCX
function docxRuns(inlines, links) {
  return inlines
    .map((x) => {
      // Ordre imposé par le schéma OOXML (Word refuse un ordre différent) : rStyle, puis b, i
      const pr = `${x.code ? '<w:rStyle w:val="CodeChar"/>' : x.href ? '<w:rStyle w:val="Hyperlink"/>' : ""}${x.b ? "<w:b/>" : ""}${x.i ? "<w:i/>" : ""}`;
      const run = `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ""}<w:t xml:space="preserve">${esc(x.text)}</w:t></w:r>`;
      if (!x.href) return run;
      links.push(x.href);
      return `<w:hyperlink r:id="rIdL${links.length}">${run}</w:hyperlink>`;
    })
    .join("");
}
const wp = (inner, style, extra = "") => `<w:p>${style || extra ? `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ""}${extra}</w:pPr>` : ""}${inner}</w:p>`;

function docxBody(title, blocks) {
  const links = [];
  let nums = 0;
  const numIds = [];
  const parts = [wp(docxRuns([{ text: title }], links), "Title")];
  for (const b of blocks) {
    if (b.type === "h") parts.push(wp(docxRuns(b.inlines, links), `Heading${b.level}`));
    else if (b.type === "p") parts.push(wp(docxRuns(b.inlines, links)));
    else if (b.type === "quote") parts.push(wp(docxRuns(b.inlines, links), "Quote"));
    else if (b.type === "code") parts.push(...b.text.split("\n").map((l) => wp(docxRuns([{ text: l || " " }], links), "Code")));
    else if (b.type === "hr") parts.push(wp("", "", '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="999999"/></w:pBdr>'));
    else if (b.type === "ul" || b.type === "ol") {
      const id = b.type === "ul" ? 1 : (numIds.push(++nums + 1), nums + 1); // une numérotation par liste (repart de 1)
      parts.push(...b.items.map((it) => wp(docxRuns(it, links), "ListParagraph", `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr>`)));
    } else if (b.type === "table") {
      const rows = b.rows.map((r, ri) => `<w:tr>${r.map((c) => `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr>${wp(docxRuns(ri === 0 ? c.map((x) => ({ ...x, b: true })) : c, links))}</w:tc>`).join("")}</w:tr>`);
      parts.push(`<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/></w:tblPr>${rows.join("")}</w:tbl>`, wp(""));
    }
  }
  return { xml: parts.join(""), links, numIds };
}

export function toDocx({ title, blocks }) {
  const { xml, links, numIds } = docxBody(title, blocks);
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const files = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    "docProps/core.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(title)}</dc:title><dc:creator>AI Chat Sidebar</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().replace(/\.\d+Z$/, "Z")}</dcterms:created></cp:coreProperties>`,
    "word/_rels/document.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdN" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>${links.map((h, i) => `<Relationship Id="rIdL${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(h)}" TargetMode="External"/>`).join("")}</Relationships>`,
    "word/document.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${xml}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    "word/styles.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>${[1, 2, 3].map((l) => `<w:style w:type="paragraph" w:styleId="Heading${l}"><w:name w:val="heading ${l}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="${l - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${[32, 28, 24][l - 1]}"/></w:rPr></w:style>`).join("")}<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="567"/></w:pPr><w:rPr><w:i/><w:color w:val="555555"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:spacing w:after="0"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="20"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="60"/><w:ind w:left="720"/></w:pPr></w:style><w:style w:type="character" w:styleId="CodeChar"><w:name w:val="Code Char"/><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/></w:rPr></w:style><w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style><w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`).join("")}</w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`,
    "word/numbering.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${numIds.map((id) => `<w:num w:numId="${id}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join("")}</w:numbering>`,
  };
  return zip(Object.entries(files));
}

// ODT
function odtSpans(inlines) {
  return inlines
    .map((x) => {
      const style = x.code ? "Tcode" : x.b && x.i ? "Tbi" : x.b ? "Tb" : x.i ? "Ti" : null;
      let t = esc(x.text).replace(/\t/g, "<text:tab/>");
      t = t.replace(/ {2,}/g, (m) => ` <text:s text:c="${m.length - 1}"/>`);
      if (style) t = `<text:span text:style-name="${style}">${t}</text:span>`;
      return x.href ? `<text:a xlink:type="simple" xlink:href="${esc(x.href)}">${t}</text:a>` : t;
    })
    .join("");
}

function odtBody(title, blocks) {
  const out = [`<text:p text:style-name="Title">${esc(title)}</text:p>`];
  let tables = 0;
  for (const b of blocks) {
    if (b.type === "h") out.push(`<text:h text:style-name="Heading_20_${b.level}" text:outline-level="${b.level}">${odtSpans(b.inlines)}</text:h>`);
    else if (b.type === "p") out.push(`<text:p text:style-name="Standard">${odtSpans(b.inlines)}</text:p>`);
    else if (b.type === "quote") out.push(`<text:p text:style-name="Quotations">${odtSpans(b.inlines)}</text:p>`);
    else if (b.type === "code") out.push(...b.text.split("\n").map((l) => `<text:p text:style-name="Preformatted_20_Text">${odtSpans([{ text: l }])}</text:p>`));
    else if (b.type === "hr") out.push('<text:p text:style-name="Horizontal_20_Line"/>');
    else if (b.type === "ul" || b.type === "ol")
      out.push(`<text:list text:style-name="${b.type === "ul" ? "Lbullet" : "Lnum"}">${b.items.map((it) => `<text:list-item><text:p text:style-name="Standard">${odtSpans(it)}</text:p></text:list-item>`).join("")}</text:list>`);
    else if (b.type === "table") {
      const n = Math.max(...b.rows.map((r) => r.length));
      tables++;
      out.push(
        `<table:table table:name="Tableau${tables}" table:style-name="Tbl"><table:table-column table:number-columns-repeated="${n}" table:style-name="TblCol"/>${b.rows
          .map((r, ri) => `<table:table-row>${Array.from({ length: n }, (_, k) => `<table:table-cell table:style-name="TblCell" office:value-type="string"><text:p text:style-name="Standard">${odtSpans((r[k] ?? []).map((x) => (ri === 0 ? { ...x, b: true } : x)))}</text:p></table:table-cell>`).join("")}</table:table-row>`)
          .join("")}</table:table>`
      );
    }
  }
  return out.join("");
}

export function toOdt({ title, blocks }) {
  const NS =
    'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" office:version="1.3"';
  const auto = `<office:automatic-styles><style:style style:name="Tb" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style><style:style style:name="Ti" style:family="text"><style:text-properties fo:font-style="italic"/></style:style><style:style style:name="Tbi" style:family="text"><style:text-properties fo:font-weight="bold" fo:font-style="italic"/></style:style><style:style style:name="Tcode" style:family="text"><style:text-properties style:font-name="Liberation Mono" fo:font-family="'Liberation Mono', Consolas, monospace"/></style:style><style:style style:name="Tbl" style:family="table"><style:table-properties table:align="margins"/></style:style><style:style style:name="TblCol" style:family="table-column"/><style:style style:name="TblCell" style:family="table-cell"><style:table-cell-properties fo:padding="0.1cm" fo:border="0.5pt solid #999999"/></style:style><text:list-style style:name="Lbullet"><text:list-level-style-bullet text:level="1" text:bullet-char="•"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" fo:text-indent="-0.6cm" fo:margin-left="1.2cm"/></style:list-level-properties></text:list-level-style-bullet></text:list-style><text:list-style style:name="Lnum"><text:list-level-style-number text:level="1" style:num-format="1" style:num-suffix="."><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" fo:text-indent="-0.6cm" fo:margin-left="1.2cm"/></style:list-level-properties></text:list-level-style-number></text:list-style></office:automatic-styles>`;
  const para = (name, display, props, text) => `<style:style style:name="${name}" style:display-name="${display}" style:family="paragraph" style:parent-style-name="Standard">${props ? `<style:paragraph-properties ${props}/>` : ""}${text ? `<style:text-properties ${text}/>` : ""}</style:style>`;
  const styles = `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${NS}><office:styles><style:default-style style:family="paragraph"><style:paragraph-properties fo:margin-bottom="0.2cm"/><style:text-properties fo:font-size="11pt" fo:language="fr" fo:country="FR"/></style:default-style><style:style style:name="Standard" style:family="paragraph" style:class="text"/>${para("Title", "Title", 'fo:margin-bottom="0.4cm"', 'fo:font-size="18pt" fo:font-weight="bold"')}${[1, 2, 3]
    .map((l) => para(`Heading_20_${l}`, `Heading ${l}`, 'fo:margin-top="0.4cm" fo:keep-with-next="always"', `fo:font-size="${[16, 14, 12][l - 1]}pt" fo:font-weight="bold"`).replace("<style:style ", `<style:style style:default-outline-level="${l}" `))
    .join("")}${para("Quotations", "Quotations", 'fo:margin-left="1cm"', 'fo:font-style="italic" fo:color="#555555"')}${para("Preformatted_20_Text", "Preformatted Text", 'fo:margin-bottom="0cm" fo:background-color="#f2f2f2"', "style:font-name=\"Liberation Mono\" fo:font-family=\"'Liberation Mono', Consolas, monospace\" fo:font-size=\"10pt\"")}${para("Horizontal_20_Line", "Horizontal Line", 'fo:border-bottom="0.5pt solid #999999" fo:margin-bottom="0.3cm"', "")}</office:styles></office:document-styles>`;
  const files = [
    ["mimetype", "application/vnd.oasis.opendocument.text"], // en premier, non compressé (exigence ODF)
    ["META-INF/manifest.xml", `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/></manifest:manifest>`],
    ["meta.xml", `<?xml version="1.0" encoding="UTF-8"?><office:document-meta ${NS}><office:meta><dc:title>${esc(title)}</dc:title><meta:generator>AI Chat Sidebar</meta:generator></office:meta></office:document-meta>`],
    ["styles.xml", styles],
    ["content.xml", `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS}>${auto}<office:body><office:text>${odtBody(title, blocks)}</office:text></office:body></office:document-content>`],
  ];
  return zip(files);
}

// ---- ZIP (méthode stockée) ----

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(u8) {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Archive ZIP sans compression (lisible par tous les lecteurs) ; noms en UTF-8. */
export function zip(entries) {
  const enc = new TextEncoder();
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const nameB = enc.encode(name);
    const data = typeof content === "string" ? enc.encode(content) : content;
    const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0x0800, true); // UTF-8
    lh.setUint16(8, 0, true);
    lh.setUint16(10, time, true);
    lh.setUint16(12, date, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true);
    lh.setUint32(22, data.length, true);
    lh.setUint16(26, nameB.length, true);
    locals.push(new Uint8Array(lh.buffer), nameB, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true);
    ch.setUint16(12, time, true);
    ch.setUint16(14, date, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true);
    ch.setUint32(24, data.length, true);
    ch.setUint16(28, nameB.length, true);
    ch.setUint32(42, offset, true);
    centrals.push(new Uint8Array(ch.buffer), nameB);
    offset += 30 + nameB.length + data.length;
  }
  const cdSize = centrals.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const parts = [...locals, ...centrals, new Uint8Array(end.buffer)];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let p = 0;
  for (const part of parts) out.set(part, p), (p += part.length);
  return out;
}

export const DOC_TYPES = {
  odt: { label: "OpenDocument (.odt)", mime: "application/vnd.oasis.opendocument.text", make: toOdt },
  docx: { label: "Word (.docx)", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", make: toDocx },
};
