import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderMarkdown } from "../lib/markdown.js";

const { window } = new JSDOM("<!doctype html><body></body>");
const doc = window.document;

function render(md) {
  const box = doc.createElement("div");
  box.append(renderMarkdown(md, doc));
  return box;
}
const html = (md) => render(md).innerHTML;

test("Markdown : titres, emphase, code inline, listes, citation, séparateur", () => {
  const box = render("# Titre\n\nUn **gras**, de l'*italique*, du ~~barré~~ et `du code`.\n\n- a\n- b\n  - b1\n\n1. un\n2. deux\n\n> citation\n\n---");
  assert.equal(box.querySelector("h1").textContent, "Titre");
  assert.equal(box.querySelector("strong").textContent, "gras");
  assert.equal(box.querySelector("em").textContent, "italique");
  assert.equal(box.querySelector("del").textContent, "barré");
  assert.equal(box.querySelector("p code").textContent, "du code");
  assert.equal(box.querySelectorAll("ul > li").length, 3);
  assert.equal(box.querySelector("ul ul li").textContent, "b1");
  assert.deepEqual([...box.querySelectorAll("ol > li")].map((l) => l.textContent), ["un", "deux"]);
  assert.equal(box.querySelector("blockquote").textContent.trim(), "citation");
  assert.ok(box.querySelector("hr"));
});

test("Markdown : blocs de code (langue, contenu littéral, fence non fermée pendant le streaming)", () => {
  const box = render("Avant\n\n```js\nconst a = '<b>x</b>' && 1;\n\n  indenté\n```\n\nAprès");
  assert.equal(box.querySelector(".code-lang").textContent, "js");
  assert.equal(box.querySelector("pre code").textContent, "const a = '<b>x</b>' && 1;\n\n  indenté");
  assert.equal(box.querySelector("pre code b"), null);
  assert.equal(box.querySelectorAll("p").length, 2);
  // flux en cours : fence ouverte, jamais fermée
  const partial = render("```py\nprint(1)\nprint(");
  assert.equal(partial.querySelector("pre code").textContent, "print(1)\nprint(");
  // fence de 4 backticks contenant 3 backticks
  assert.equal(render("````\n```\nx\n```\n````").querySelector("code").textContent, "```\nx\n```");
});

test("Markdown : tableaux avec alignement et cellules manquantes", () => {
  const box = render("| Nom | Qté | Prix |\n|:----|:---:|-----:|\n| pomme | 3 | 1,20 |\n| poire | 2 |\n\nFin");
  const ths = [...box.querySelectorAll("th")];
  assert.deepEqual(ths.map((t) => t.textContent), ["Nom", "Qté", "Prix"]);
  assert.deepEqual(ths.map((t) => t.style.textAlign), ["left", "center", "right"]);
  const rows = box.querySelectorAll("tbody tr");
  assert.equal(rows.length, 2);
  assert.equal(rows[1].querySelectorAll("td").length, 3);
  assert.equal(box.querySelector("table").closest(".table-wrap") !== null, true);
  assert.equal(box.querySelector("p").textContent, "Fin");
});

test("Markdown : liens sûrs, liens dangereux neutralisés, images jamais chargées", () => {
  const box = render(
    "[ok](https://exemple.org/a?b=1) [mail](mailto:x@y.z) [js](javascript:alert(1)) [data](data:text/html,<script>alert(1)</script>) " +
      "![pixel](https://tracker.example/p.png) auto https://exemple.org/doc. fin"
  );
  const links = [...box.querySelectorAll("a")];
  assert.deepEqual(links.map((a) => a.getAttribute("href")), ["https://exemple.org/a?b=1", "mailto:x@y.z", "https://tracker.example/p.png", "https://exemple.org/doc"]);
  for (const a of links) {
    assert.equal(a.target, "_blank");
    assert.match(a.rel, /noopener/);
    assert.ok(a.title);
  }
  assert.equal(box.querySelector("img"), null);
  assert.match(box.textContent, /\[image : pixel\]/);
  assert.match(box.textContent, /js \(javascript:alert\(1\)\)/); // visible mais inerte
  assert.ok(!/javascript:/i.test([...box.querySelectorAll("[href],[src]")].map((n) => n.getAttribute("href") || n.getAttribute("src")).join(" ")));
});

test("Markdown : contenu hostile => aucun élément ni attribut dangereux", () => {
  const hostile = [
    "<script>alert(1)</script>",
    '<img src=x onerror="alert(1)">',
    "<iframe src='https://evil.example'></iframe>",
    '<a href="javascript:alert(1)" onclick="alert(2)">clic</a>',
    '**<svg onload=alert(1)>** [x](<javascript:alert(1)>)',
    "| <img src=x onerror=alert(1)> | b |\n|---|---|\n| <script>1</script> | d |",
    "- <style>body{display:none}</style>\n> <object data=x></object>",
    "# <b onmouseover=alert(1)>t</b>",
    "`<script>`\n\n```html\n<script>alert(1)</script>\n```",
  ].join("\n\n");
  const box = render(hostile);
  for (const sel of ["script", "img", "iframe", "svg", "style", "object", "embed", "form", "input", "link", "meta", "b"]) {
    assert.equal(box.querySelectorAll(sel).length, 0, `<${sel}> ne doit pas exister`);
  }
  for (const n of box.querySelectorAll("*")) {
    for (const a of n.attributes) assert.ok(!/^on/i.test(a.name), `attribut ${a.name} interdit`);
  }
  assert.match(box.textContent, /<script>alert\(1\)<\/script>/); // le texte reste lisible, mais inerte
});

test("Markdown : soulignés dans les mots, retours à la ligne, listes sans ligne vide avant", () => {
  const box = render("Variable snake_case_name et a_b_c, mais _vrai italique_\nsecond ligne\n\nVoici :\n- un\n- deux");
  assert.deepEqual([...box.querySelectorAll("em")].map((e) => e.textContent), ["vrai italique"], "pas d'italique dans les identifiants");
  assert.equal(box.querySelector("p br") !== null, true);
  assert.equal(box.querySelectorAll("li").length, 2);
  assert.match(box.textContent, /snake_case_name/);
});

test("Markdown : liste numérotée à numéro de départ, éléments multi-paragraphes avec code", () => {
  const box = render("3. trois\n4. quatre\n\n1. étape\n\n   ```sh\n   ls -la\n   ```\n2. suite");
  const lists = box.querySelectorAll("ol");
  assert.equal(lists[0].start, 3);
  assert.equal(box.querySelector("ol li pre code").textContent, "ls -la");
  assert.equal(box.querySelectorAll("li").length, 4);
});

test("Markdown : gros texte rendu rapidement", () => {
  const big = Array.from({ length: 2000 }, (_, i) => `Ligne **${i}** avec \`code\` et [lien](https://x.org/${i}) et du texte.`).join("\n\n");
  const t0 = Date.now();
  const box = render(big);
  assert.equal(box.querySelectorAll("p").length, 2000);
  assert.ok(Date.now() - t0 < 3000, `trop lent : ${Date.now() - t0} ms`);
});
