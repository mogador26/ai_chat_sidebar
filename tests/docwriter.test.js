// Feature 032 : export en .odt / .docx (Markdown → blocs → XML → ZIP), relu par l'extracteur de l'extension.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { JSDOM } from "jsdom";
import { parseMarkdown, parseInline, toDocx, toOdt, conversationBlocks, crc32 } from "../lib/docwriter.js";
import { extractDocument, openZip } from "../lib/docextract.js";

globalThis.DOMParser ??= new JSDOM("").window.DOMParser;

const MD = `## Résumé

Le **turbo** augmente la *pression* ; voir \`config.yml\` et [la doc](https://doc.example/turbo).

- premier point
- second point

1. étape un
2. étape deux

> Citation importante

| Pièce | Prix |
|---|---|
| Plaquettes | 42 € |

\`\`\`
code   indenté
\`\`\``;

test("Markdown → blocs : titres, gras, italique, code, liens, listes, citations, tableaux, code", () => {
  assert.deepEqual(parseInline("a **b** *c* `d` [e](https://x.example)"), [{ text: "a " }, { text: "b", b: true }, { text: " " }, { text: "c", i: true }, { text: " " }, { text: "d", code: true }, { text: " " }, { text: "e", href: "https://x.example" }]);
  assert.deepEqual(parseMarkdown(MD).map((b) => b.type), ["h", "p", "ul", "ol", "quote", "table", "code"]);
  assert.equal(parseMarkdown(MD).find((b) => b.type === "code").text, "code   indenté");
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});

for (const [ext, make] of [["docx", toDocx], ["odt", toOdt]]) {
  test(`${ext} : archive valide, relue par l'extracteur (texte et structure)`, async () => {
    const bytes = make({ title: "Note « turbo » & <test>", blocks: parseMarkdown(MD) });
    const zip = openZip(bytes);
    if (ext === "odt") assert.equal(zip.names[0], "mimetype");
    const { text } = await extractDocument({ name: `x.${ext}`, bytes });
    for (const s of ["Note « turbo » & <test>", "Résumé", "Le turbo augmente la pression", "premier point", "étape deux", "Citation importante", "Plaquettes | 42 €"]) assert.ok(text.includes(s), `${ext} : « ${s} » absent de\n${text}`);
    assert.match(text, /code\s+indenté/, "bloc de code (l'extracteur normalise les espaces)");
    // Contrôle par LibreOffice quand il est installé (développement local)
    let soffice = null;
    try {
      soffice = execFileSync("sh", ["-c", "command -v soffice || command -v libreoffice"], { encoding: "utf8" }).trim();
    } catch {
      /* absent (CI) */
    }
    if (soffice) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "docw-"));
      fs.writeFileSync(path.join(dir, `t.${ext}`), bytes);
      execFileSync(soffice, ["--headless", "--convert-to", "txt:Text (encoded):UTF8", "--outdir", dir, path.join(dir, `t.${ext}`)], { stdio: "ignore", timeout: 120000 });
      const txt = fs.readFileSync(path.join(dir, "t.txt"), "utf8");
      assert.match(txt, /Plaquettes/);
      assert.match(txt, /étape deux/);
      assert.match(txt, /code {3}indenté/, "espaces du code conservés");
    }
  });
}

test("conversation : « Vous » / « Assistant », question affichée, sources citées", async () => {
  const conv = { title: "Freins", createdAt: 1765440000000, messages: [{ role: "user", content: "Q [E-MAIL 1]", display: "Quand changer ?" }, { role: "assistant", content: "Tous les **20 000 km** [1].", model: "m1", sources: [{ n: 1, docName: "manuel.pdf", page: 3, url: "https://g.example/m.pdf" }] }] };
  const { text } = await extractDocument({ name: "c.docx", bytes: toDocx({ title: conv.title, blocks: conversationBlocks(conv) }) });
  assert.match(text, /Vous\nQuand changer \?\nAssistant \(m1\)\nTous les 20 000 km \[1\]\.\nSources\nmanuel\.pdf, p\. 3 — https:\/\/g\.example\/m\.pdf/);
});
