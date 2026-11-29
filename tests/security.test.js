// Tests de sécurité (audit du 2026-11-21) : contournements du filtre d'adresses privées, robustesse du rendu Markdown.
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { isPrivateHost, webFetch } from "../lib/web.js";
import { renderMarkdown } from "../lib/markdown.js";

test("SSRF : web_fetch refuse toutes les écritures d'adresses locales / privées", async () => {
  const blocked = [
    "http://localhost./", "http://foo.localhost./", "http://[::ffff:127.0.0.1]/", "http://[::ffff:a00:1]/", "http://[::ffff:192.168.1.1]/",
    "http://[::]/", "http://0.0.0.0/", "http://2130706433/", "http://0x7f.1/", "http://127.1/", "http://100.64.0.1/", "http://100.127.255.254/",
    "http://198.18.0.1/", "http://192.0.0.8/", "http://224.0.0.1/", "http://255.255.255.255/", "http://[fe80::1]/", "http://[fd12::1]/",
    "http://[::1]/", "http://10.0.0.1./", "http://router.home.arpa/", "http://nas.lan/", "http://printer.local./",
  ];
  for (const u of blocked) {
    assert.equal(isPrivateHost(new URL(u).hostname), true, u);
    await assert.rejects(webFetch(u, { fetchImpl: async () => { throw new Error("ne doit pas être appelé"); } }), /privée|locale/, u);
  }
  for (const u of ["https://exemple.org/", "https://100.200.1.1/", "https://8.8.8.8/", "https://[2001:db8::1]/", "https://sub.domaine.fr./x"]) {
    assert.equal(isPrivateHost(new URL(u).hostname), false, u);
  }
});

test("Markdown : pas de blocage ni de débordement de pile sur des entrées piégées", () => {
  const doc = new JSDOM("").window.document;
  const N = 20000;
  const cases = {
    citationsImbriquées: ">".repeat(N) + " x",
    listesImbriquées: Array.from({ length: 2000 }, (_, i) => " ".repeat(i * 2) + "- x").join("\n"),
    crochets: "[".repeat(N),
    liensOuverts: "[a](".repeat(N),
    mélange: "**a *b `c [d](e ".repeat(N / 10),
    emphases: "*a".repeat(N),
    gras: "**a".repeat(N),
    barré: "~~a".repeat(N),
    code: "`a".repeat(N),
  };
  for (const [k, v] of Object.entries(cases)) {
    const t = performance.now();
    const frag = renderMarkdown(v, doc);
    const ms = performance.now() - t;
    assert.ok(frag.textContent.length > 0, k);
    assert.ok(ms < 1500, `${k} : ${ms.toFixed(0)} ms`);
  }
  // Le rendu normal reste correct
  const ok = renderMarkdown("> > cité **gras** [lien](https://a.fr) `code`", doc);
  assert.equal(ok.querySelector("blockquote blockquote strong").textContent, "gras");
  assert.equal(ok.querySelector("a").getAttribute("href"), "https://a.fr/");
  assert.equal(ok.querySelector("code").textContent, "code");
});
