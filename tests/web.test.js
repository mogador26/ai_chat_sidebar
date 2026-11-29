// Recherche web et lecture de pages : moteurs simulés (fetch injecté), nettoyage HTML, garde-fous.
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { DEFAULT_SETTINGS } from "../lib/storage.js";
import { ToolRegistry } from "../lib/tools.js";
import { webSearch, webFetch, htmlToText, isPrivateHost, formatSearchResults, webOrigins } from "../lib/web.js";

globalThis.DOMParser = new JSDOM("").window.DOMParser;

const resp = (body, { status = 200, type = "text/html", url = "" } = {}) => {
  const r = new Response(body, { status, headers: { "content-type": type } });
  if (url) Object.defineProperty(r, "url", { value: url });
  return r;
};

const DDG = `<html><body>
<div class="result results_links web-result"><a class="result__a" href="//duckduckgo.com/l/?uddg=${encodeURIComponent("https://exemple.org/a?x=1&y=2")}&rut=abc">Titre <b>A</b></a><a class="result__snippet">Extrait A</a></div>
<div class="result result--ad"><a class="result__a" href="//duckduckgo.com/l/?uddg=${encodeURIComponent("https://pub.example/")}">Pub</a></div>
<div class="result"><a class="result__a" href="https://direct.example/b">Titre B</a><a class="result__snippet">Extrait B</a></div>
</body></html>`;

test("DuckDuckGo : parse les résultats, décode les redirections, ignore les publicités", async () => {
  let seen;
  const fetchImpl = async (url, init) => ((seen = { url, init }), resp(DDG));
  const r = await webSearch({ webEngine: "duckduckgo", webMaxResults: 5 }, "firefox ia", { fetchImpl });
  assert.equal(seen.init.method, "POST");
  assert.match(seen.init.body, /q=firefox\+ia/);
  assert.deepEqual(r, [
    { title: "Titre A", url: "https://exemple.org/a?x=1&y=2", snippet: "Extrait A" },
    { title: "Titre B", url: "https://direct.example/b", snippet: "Extrait B" },
  ]);
  assert.match(formatSearchResults(r, "q"), /^\[1\] Titre A\nhttps:\/\/exemple\.org\/a\?x=1&y=2\nExtrait A/);
  assert.equal(formatSearchResults([], "zzz"), "Aucun résultat web pour « zzz ».");
});

test("SearXNG et Brave : URL, authentification, limites et erreurs lisibles", async () => {
  let seen;
  const sx = async (url, init) => ((seen = { url, init }), resp(JSON.stringify({ results: [{ title: "T1", url: "https://a.example", content: "c1" }, { title: "T2", url: "https://b.example", content: "c2" }] }), { type: "application/json" }));
  const r = await webSearch({ webEngine: "searxng", webSearchUrl: "https://searx.test/", webMaxResults: 1 }, "x y", { fetchImpl: sx });
  assert.equal(seen.url, "https://searx.test/search?q=x+y&format=json");
  assert.equal(r.length, 1);
  await assert.rejects(webSearch({ webEngine: "searxng", webSearchUrl: "https://searx.test" }, "q", { fetchImpl: async () => resp("no", { status: 403 }) }), /format JSON/);
  await assert.rejects(webSearch({ webEngine: "searxng" }, "q", { fetchImpl: sx }), /non configurée/);

  const brave = async (url, init) => ((seen = { url, init }), resp(JSON.stringify({ web: { results: [{ title: "B", url: "https://b.example", description: "d <strong>x</strong>" }] } }), { type: "application/json" }));
  const b = await webSearch({ webEngine: "brave", webSearchToken: "K", webMaxResults: 3 }, "q", { fetchImpl: brave });
  assert.equal(seen.init.headers["X-Subscription-Token"], "K");
  assert.match(seen.url, /count=3/);
  assert.equal(b[0].snippet, "d x");
  await assert.rejects(webSearch({ webEngine: "brave" }, "q", { fetchImpl: brave }), /Clé API/);
  await assert.rejects(webSearch({ webEngine: "brave", webSearchToken: "K" }, "q", { fetchImpl: async () => { throw new TypeError("NetworkError"); } }), /accès au site non autorisé/);
});

test("htmlToText : retire scripts/menus, garde le contenu principal et la structure", () => {
  const { title, text } = htmlToText(`<html><head><title> Ma page </title><script>evil()</script></head><body><nav>MENU</nav><main><h1>Titre</h1><p>Un  paragraphe.</p><ul><li>a</li><li>b</li></ul></main><footer>PIED</footer></body></html>`);
  assert.equal(title, "Ma page");
  assert.equal(text, "Titre\nUn paragraphe.\na\nb");
});

test("web_fetch : refuse les adresses privées et les redirections vers elles, types binaires, HTTP", async () => {
  for (const u of ["http://localhost:11434/api", "http://192.168.1.2/", "http://169.254.169.254/latest", "http://intranet/", "http://[::1]/", "http://nas.local/"]) {
    await assert.rejects(webFetch(u, { fetchImpl: async () => resp("x") }), /privée|locale/, u);
  }
  assert.equal(isPrivateHost("exemple.org"), false);
  await assert.rejects(webFetch("file:///etc/passwd", { fetchImpl: async () => resp("x") }), /http/);
  await assert.rejects(webFetch("https://ok.example/", { fetchImpl: async () => resp("x", { url: "http://127.0.0.1/admin" }) }), /Redirection/);
  await assert.rejects(webFetch("https://ok.example/f.pdf", { fetchImpl: async () => resp("%PDF", { type: "application/pdf" }) }), /non pris en charge/);
  await assert.rejects(webFetch("https://ok.example/", { fetchImpl: async () => resp("nope", { status: 404 }) }), /HTTP 404/);
  const p = await webFetch("https://ok.example/p", { fetchImpl: async () => resp("<title>T</title><body><p>" + "mot ".repeat(100) + "</p></body>"), maxChars: 50 });
  assert.equal(p.title, "T");
  assert.ok(p.text.length <= 80);
});

test("registre : outils web exposés uniquement si activés, exécutés avec fetch injecté", async () => {
  const mk = (patch) =>
    new ToolRegistry({
      getConfig: async () => ({ mcpServers: [], remoteRag: [], settings: { ...DEFAULT_SETTINGS, ...patch } }),
      fetchImpl: async (url) => (String(url).includes("duckduckgo") ? resp(DDG) : resp("<title>Doc</title><main><p>Contenu</p></main>")),
    });
  const off = mk({});
  await off.refresh();
  assert.equal(off.list().length, 0);

  const reg = mk({ webSearchEnabled: true });
  await reg.refresh();
  assert.deepEqual(reg.list().map((t) => [t.wireName, t.approvalKey]), [["web_search", "web:search"], ["web_fetch", "web:fetch"]]);
  const s = await reg.call("web_search", { query: "firefox" });
  assert.equal(s.isError, false);
  assert.match(s.text, /\[1\] Titre A/);
  const f = await reg.call("web_fetch", { url: "https://exemple.org/a" });
  assert.match(f.text, /^Doc\nhttps:\/\/exemple\.org\/a\n\nContenu/);
  const bad = await reg.call("web_fetch", { url: "http://localhost/x" });
  assert.equal(bad.isError, true);
  assert.match(bad.text, /privée/);

  const only = mk({ webSearchEnabled: true, webFetchEnabled: false });
  await only.refresh();
  assert.deepEqual(only.list().map((t) => t.wireName), ["web_search"]);
});

test("webOrigins : tous les sites si lecture de pages, sinon seulement le moteur", () => {
  assert.deepEqual(webOrigins({ webFetchEnabled: true }), ["<all_urls>"]);
  assert.deepEqual(webOrigins({ webFetchEnabled: false, webEngine: "duckduckgo" }), ["https://html.duckduckgo.com/*"]);
  assert.deepEqual(webOrigins({ webFetchEnabled: false, webEngine: "searxng", webSearchUrl: "https://s.test:8080/x" }), ["https://s.test/*"]);
});
