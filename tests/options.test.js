// Test d'intégration de la page d'options dans jsdom (vrai options.html + options.js).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";
import "fake-indexeddb/auto";
import { listen, readBody, sse, sleep } from "./helpers.js";

// API `browser` minimale : seulement les permissions (le stockage retombe sur la mémoire).
const permCalls = [];
let permGrant = true;
globalThis.browser = {
  permissions: {
    request: async ({ origins }) => (permCalls.push(origins), permGrant),
    contains: async () => permGrant,
  },
};

const html = fs.readFileSync(new URL("../options/options.html", import.meta.url), "utf8").replace(/<script[\s\S]*?<\/script>/g, "");
let dom;
function installDom(hash = "") {
  dom = new JSDOM(html, { pretendToBeVisual: true, url: "http://localhost/options.html" + hash });
  const w = dom.window;
  Object.assign(globalThis, { window: w, document: w.document, location: w.location, history: w.history, DOMParser: w.DOMParser });
  globalThis.URL.createObjectURL = () => "blob:test";
}
installDom();
globalThis.__AICHAT_NO_AUTOINIT__ = true;
const { init } = await import("../options/options.js");
const store = await import("../lib/storage.js");
const ragdb = await import("../lib/ragdb.js");

async function waitFor(fn, { timeout = 10000, label = "condition" } = {}) {
  const t0 = Date.now();
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* réessayer */
    }
    if (Date.now() - t0 > timeout) throw new Error(`timeout : ${label}`);
    await sleep(15);
  }
}
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const byText = (sel, text, root = document) => $$(sel, root).find((n) => n.textContent.trim().includes(text));
const fieldInput = (formSel, label) => {
  const f = $$(`${formSel} .field`).find((n) => n.querySelector(".label")?.textContent.includes(label));
  assert.ok(f, `champ « ${label} » introuvable`);
  return f.querySelector("input,select,textarea");
};
const set = (input, value) => {
  input.value = value;
  input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  input.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
};
const flashText = (root = document) => $$(".flash:not([hidden])", root).map((n) => n.textContent).join(" | ");

async function reset() {
  for (const k of ["saveProviders", "saveMcpServers", "saveRemoteRag"]) await store[k]([]);
  await store.saveSettings({ ...store.DEFAULT_SETTINGS });
  for (const c of await ragdb.listCollections()) await ragdb.deleteCollection(c.id);
  permCalls.length = 0;
  permGrant = true;
}
async function boot(hash = "") {
  installDom(hash);
  await reset();
  return init();
}

// ---- Fournisseurs ----------------------------------------------------------------------------------------

test("options : onglets et état vide", async () => {
  await boot();
  assert.equal($$("#tabs button").length, 6);
  assert.equal($("#tabs button[aria-selected=true]").dataset.tab, "providers");
  assert.match($("#app").textContent, /Aucun fournisseur/);
  const app = await init();
  await app.show("rag");
  assert.match($("#app h2").textContent, /RAG/);
  assert.equal($("#tabs button[aria-selected=true]").dataset.tab, "rag");
  installDom("#mcp");
  await init();
  assert.equal($("#tabs button[aria-selected=true]").dataset.tab, "mcp");
});

test("options : ajout d'un fournisseur avec préréglage, URL, token ; permission demandée synchronement", async () => {
  await boot();
  byText("button", "Ajouter un fournisseur").click();
  const form = "[data-form=provider]";
  assert.ok($(form));

  set(fieldInput(form, "Préréglage"), "ollama");
  assert.equal(fieldInput(form, "URL de base").value, "http://localhost:11434/v1");
  assert.equal(fieldInput(form, "Nom").value, "Ollama");
  set(fieldInput(form, "Préréglage"), "anthropic");
  assert.equal(fieldInput(form, "Type d'API").value, "anthropic");
  assert.match($(`${form} .hint`).textContent + $(form).textContent, /\/v1\/messages/);

  // Validation : URL invalide
  set(fieldInput(form, "URL de base"), "pas une url");
  byText("button", "Enregistrer", $(form)).click();
  assert.match(flashText($(form)), /URL invalide/);
  assert.equal((await store.loadConfig()).providers.length, 0);
  assert.equal(permCalls.length, 0, "pas de demande de permission pour un formulaire invalide");
  // Schéma interdit
  set(fieldInput(form, "URL de base"), "ftp://exemple.org");
  byText("button", "Enregistrer", $(form)).click();
  assert.match(flashText($(form)), /http\(s\)/);
  assert.equal(permCalls.length, 0);
  set(fieldInput(form, "URL de base"), "https://api.anthropic.com/");
  const tokenInput = $(`${form} input[type=password]`);
  // (un <input> retire lui-même les retours à la ligne : on vérifie que le token collé multi-lignes est nettoyé)
  set(tokenInput, "abc\ndef");
  assert.equal(tokenInput.value, "abcdef");

  // Saisie valide : le clic déclenche permissions.request avant tout await
  set(tokenInput, "  sk-ant-secret  ");
  set(fieldInput(form, "Modèle par défaut"), "claude-test");
  byText("button", "Enregistrer", $(form)).click();
  assert.deepEqual(permCalls, [["https://api.anthropic.com/*"]], "demande de permission synchrone, motif sans chemin ni port");
  await waitFor(async () => (await store.loadConfig()).providers.length === 1, { label: "fournisseur enregistré" });
  const cfg = await store.loadConfig();
  const p = cfg.providers[0];
  assert.deepEqual([p.name, p.type, p.baseUrl, p.token, p.defaultModel, p.enabled], ["Anthropic", "anthropic", "https://api.anthropic.com", "sk-ant-secret", "claude-test", true]);
  assert.equal(cfg.settings.activeProviderId, p.id, "premier fournisseur = par défaut");
  await waitFor(() => $(".card"), { label: "carte" });
  assert.match($(".flash").textContent, /enregistré/);
  assert.match($(".card").textContent, /token : sk-a…cret/);
  assert.ok(!document.body.textContent.includes("sk-ant-secret"), "le token n'est affiché en clair que sur demande");
  // « Afficher » montre la clé en clair, « Masquer » la masque à nouveau
  const show = [...$$(".card .token-info button")].find((b) => b.textContent === "Afficher");
  show.click();
  assert.equal($(".card .token-value").textContent, "sk-ant-secret");
  show.click();
  assert.equal($(".card .token-value").textContent, "sk-a…cret");
  // la clé n'est jamais enregistrée en clair
  const raw = JSON.stringify(await globalThis.__rawStorage?.());
  if (raw) assert.ok(!raw.includes("sk-ant-secret"));
});

test("options : port ignoré dans la permission, avertissement HTTP distant, accès refusé signalé", async () => {
  await boot();
  byText("button", "Ajouter un fournisseur").click();
  const form = "[data-form=provider]";
  const url = fieldInput(form, "URL de base");
  set(url, "http://192.168.1.50:8000/v1");
  assert.equal($(`${form} .flash.warn`).hidden, true);
  set(url, "http://api.exemple.org/v1");
  assert.equal($(`${form} .flash.warn`).hidden, false);
  assert.match($(`${form} .flash.warn`).textContent, /non chiffré/);
  set(url, "http://localhost:11434/v1");
  assert.equal($(`${form} .flash.warn`).hidden, true);

  permGrant = false;
  set(fieldInput(form, "Nom"), "Local");
  byText("button", "Enregistrer", $(form)).click();
  assert.deepEqual(permCalls, [["http://localhost/*"]]);
  await waitFor(() => /n'a pas été autorisé/.test(flashText()), { label: "avertissement permission" });
  assert.equal((await store.loadConfig()).providers[0].baseUrl, "http://localhost:11434/v1");
});

test("options : test de connexion (modèles chargés, erreur 401 lisible) puis édition et suppression", async () => {
  const srv = await listen(async (req, res) => {
    await readBody(req);
    if (req.headers.authorization !== "Bearer bon") {
      res.writeHead(401, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: { message: "Incorrect API key" } }));
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ data: [{ id: "gpt-b" }, { id: "gpt-a" }] }));
  });
  try {
    await boot();
    byText("button", "Ajouter un fournisseur").click();
    const form = "[data-form=provider]";
    set(fieldInput(form, "URL de base"), srv.url + "/v1");
    set($(`${form} input[type=password]`), "mauvais");
    byText("button", "Tester et charger", $(form)).click();
    assert.deepEqual(permCalls, [["http://127.0.0.1/*"]]);
    await waitFor(() => /401/.test(flashText($(form))), { label: "erreur 401" });
    assert.match(flashText($(form)), /Incorrect API key/);
    assert.match(flashText($(form)), /vérifiez le token/);
    assert.ok(!flashText($(form)).includes("mauvais"));

    set($(`${form} input[type=password]`), "bon");
    byText("button", "Tester et charger", $(form)).click();
    await waitFor(() => /2 modèle/.test(flashText($(form))), { label: "modèles chargés" });
    assert.deepEqual($$(`${form} datalist option`).map((o) => o.value), ["gpt-a", "gpt-b"]);
    assert.equal(fieldInput(form, "Modèle par défaut").value, "gpt-a", "premier modèle proposé par défaut");

    byText("button", "Enregistrer", $(form)).click();
    await waitFor(async () => (await store.loadConfig()).providers.length === 1);
    assert.deepEqual((await store.loadConfig()).providers[0].models, ["gpt-a", "gpt-b"]);

    // Édition : on change le token, les autres champs sont conservés
    await waitFor(() => $(".card"));
    byText(".card button", "Modifier").click();
    assert.equal($(`${form} input[type=password]`).value, "bon");
    set($(`${form} input[type=password]`), "nouveau");
    byText("button", "Enregistrer", $(form)).click();
    await waitFor(async () => (await store.loadConfig()).providers[0].token === "nouveau");
    assert.equal((await store.loadConfig()).providers.length, 1);
    assert.deepEqual((await store.loadConfig()).providers[0].models, ["gpt-a", "gpt-b"]);

    // Suppression en deux temps
    await waitFor(() => byText(".card button", "Supprimer"));
    const del = byText(".card button", "Supprimer");
    del.click();
    assert.equal((await store.loadConfig()).providers.length, 1, "1er clic : demande de confirmation");
    assert.match(del.textContent, /Confirmer/);
    del.click();
    await waitFor(async () => (await store.loadConfig()).providers.length === 0, { label: "suppression" });
    assert.equal((await store.loadConfig()).settings.activeProviderId, null);
  } finally {
    await srv.close();
  }
});

test("options : changer de fournisseur par défaut et en-têtes personnalisés", async () => {
  await boot();
  await store.saveProviders([store.newProvider({ id: "a", name: "A", baseUrl: "https://a.example/v1" }), store.newProvider({ id: "b", name: "B", baseUrl: "https://b.example/v1" })]);
  await store.saveSettings({ activeProviderId: "a" });
  const app = await init();
  await app.show("providers");
  await waitFor(() => $$(".card").length === 2);
  byText(".card[data-id=b] button", "Utiliser par défaut").click();
  await waitFor(async () => (await store.loadConfig()).settings.activeProviderId === "b");
  await waitFor(() => /par défaut/.test($(".card[data-id=b]").textContent));

  byText(".card[data-id=a] button", "Modifier").click();
  const form = "[data-form=provider]";
  set(fieldInput(form, "En-têtes HTTP"), "X-Org: acme\n# commentaire\nX-Autre: 1");
  byText("button", "Enregistrer", $(form)).click();
  await waitFor(async () => (await store.loadConfig()).providers[0].headers["X-Org"] === "acme");
  assert.deepEqual((await store.loadConfig()).providers[0].headers, { "X-Org": "acme", "X-Autre": "1" });
  await waitFor(() => $(".card"));
  byText(".card[data-id=a] button", "Modifier").click();
  set(fieldInput(form, "En-têtes HTTP"), "ligne sans deux-points");
  byText("button", "Enregistrer", $(form)).click();
  assert.match(flashText($(form)), /Nom: valeur/);
});

// ---- MCP --------------------------------------------------------------------------------------------------------

function mcpMock() {
  return listen(async (req, res) => {
    if (req.method === "DELETE") {
      // fermeture de session envoyée par le client après le test de connexion
      res.writeHead(200);
      return res.end();
    }
    const body = await readBody(req);
    if (body.id === undefined) {
      res.writeHead(202);
      return res.end();
    }
    if (req.headers.authorization !== "Bearer mcp-tok") {
      res.writeHead(401);
      return res.end("no");
    }
    const reply = (result, h = {}) => {
      res.writeHead(200, { "Content-Type": "application/json", ...h });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, result }));
    };
    if (body.method === "initialize") return reply({ protocolVersion: "2025-06-18", capabilities: {}, serverInfo: { name: "demo", version: "2.0" } }, { "Mcp-Session-Id": "s" });
    if (body.method === "tools/list") return reply({ tools: [{ name: "search_docs", description: "Cherche dans les docs" }, { name: "create_ticket", description: "Crée un ticket" }] });
    reply({});
  });
}

test("options : serveur MCP — test de connexion (outils listés), erreur d'authentification, enregistrement, suppression nettoie les réglages", async () => {
  const mcp = await mcpMock();
  try {
    const app = await boot();
    await app.show("mcp");
    assert.match($("#app").textContent, /Streamable HTTP/);
    byText("button", "Ajouter un serveur MCP").click();
    const form = "[data-form=mcp]";
    set(fieldInput(form, "URL du serveur"), mcp.url + "/mcp");
    set(fieldInput(form, "Nom"), "Démo");
    set($(`${form} input[type=password]`), "faux");
    byText("button", "Tester la connexion", $(form)).click();
    assert.deepEqual(permCalls.at(-1), ["http://127.0.0.1/*"]);
    await waitFor(() => /Échec/.test(flashText($(form))), { label: "échec auth" });
    assert.match(flashText($(form)), /401/);
    assert.match(flashText($(form)), /token/i);

    set($(`${form} input[type=password]`), "mcp-tok");
    byText("button", "Tester la connexion", $(form)).click();
    await waitFor(() => /demo 2\.0/.test(flashText($(form))), { label: "connexion réussie" });
    assert.match(flashText($(form)), /2 outil/);
    assert.deepEqual($$(`${form} .toollist strong`).map((n) => n.textContent), ["search_docs", "create_ticket"]);

    byText("button", "Enregistrer", $(form)).click();
    await waitFor(async () => (await store.loadConfig()).mcpServers.length === 1);
    const srv = (await store.loadConfig()).mcpServers[0];
    assert.deepEqual([srv.name, srv.url, srv.token, srv.transport, srv.enabled], ["Démo", mcp.url + "/mcp", "mcp-tok", "auto", true]);

    await store.saveSettings({ disabledTools: [`mcp:${srv.id}:x`, "mcp:autre:y"], approvedTools: [`mcp:${srv.id}:z`, "rag:local"] });
    await waitFor(() => byText(".card button", "Supprimer"));
    const del = byText(".card button", "Supprimer");
    del.click();
    del.click();
    await waitFor(async () => (await store.loadConfig()).mcpServers.length === 0);
    const s = (await store.loadConfig()).settings;
    assert.deepEqual(s.disabledTools, ["mcp:autre:y"]);
    assert.deepEqual(s.approvedTools, ["rag:local"]);
  } finally {
    await mcp.close();
  }
});

// ---- RAG ----------------------------------------------------------------------------------------------------------

test("options : RAG — collection, import de fichiers (texte, HTML, binaire refusé), texte collé, suppression", async () => {
  const app = await boot();
  await app.show("rag");
  set($("input[placeholder^='Nom de la nouvelle collection']"), "Docs produit");
  byText("button", "Créer").click();
  await waitFor(async () => (await ragdb.listCollections()).length === 1, { label: "collection créée" });
  const col = (await ragdb.listCollections())[0];
  assert.equal(col.embedding, null);
  await waitFor(() => $("[data-form=documents]"), { label: "panneau documents" });

  const logs = [];
  const ui = {
    log: (text, cls = "") => {
      const li = document.createElement("li");
      li.className = cls;
      li.textContent = text;
      logs.push(li);
      return li;
    },
    progress: () => {},
  };
  await app.importDocuments(col.id, [
    { name: "guide.md", size: 10, text: async () => "# Guide\n\nLe turbocompresseur augmente la pression d'admission.\n\n".repeat(3) },
    { name: "page.html", size: 10, text: async () => "<html><head><style>p{}</style><script>alert(1)</script></head><body><h1>Titre</h1><p>Contenu <b>HTML</b> utile</p><p>Deuxième paragraphe</p></body></html>" },
    { name: "rapport.xls", size: 10, text: async () => "PK" },
    { name: "bin.dat", size: 10, text: async () => "abc\u0000def" },
    { name: "gros.txt", size: 30 * 1024 * 1024, text: async () => "x" },
  ], ui);
  const results = Object.fromEntries(logs.map((li) => [li.textContent.split(" :")[0], li.className]));
  assert.deepEqual(results, { "guide.md": "ok", "page.html": "ok", "rapport.xls": "error", "bin.dat": "error", "gros.txt": "error" });
  assert.match(logs.find((li) => li.textContent.startsWith("rapport.xls")).textContent, /non pris en charge/);
  assert.match(logs.find((li) => li.textContent.startsWith("bin.dat")).textContent, /binaire/);
  assert.match(logs.find((li) => li.textContent.startsWith("gros.txt")).textContent, /trop volumineux/);

  const docs = await ragdb.listDocuments(col.id);
  assert.deepEqual(docs.map((d) => d.name).sort(), ["guide.md", "page.html"]);
  const found = await ragdb.search({ collectionIds: [col.id], query: "contenu html" });
  assert.equal(found.results[0].docName, "page.html");
  assert.ok(!found.results[0].text.includes("alert(1)"), "le script du HTML n'est pas indexé");
  assert.match(found.results[0].text, /Titre/);

  // Panneau documents + suppression d'un document
  await app.show("rag");
  await waitFor(() => $$(".docs tbody tr").length === 2, { label: "liste des documents" });
  byText(".docs button", "Supprimer").click();
  await waitFor(async () => (await ragdb.listDocuments(col.id)).length === 1, { label: "document supprimé" });

  // Texte collé
  await waitFor(() => $("[data-form=documents] textarea"));
  set($("[data-form=documents] input[type=text]"), "notes.txt");
  $("[data-form=documents] textarea").value = "Notes de réunion sur la garantie du produit.";
  byText("button", "Ajouter le texte").click();
  await waitFor(async () => (await ragdb.listDocuments(col.id)).some((d) => d.name === "notes.txt"), { label: "texte collé importé" });

  // Suppression de la collection : retire aussi son id des collections actives
  await store.saveSettings({ ragCollectionIds: [col.id, "autre"] });
  await waitFor(() => byText(".card[data-id] button", "Supprimer"));
  const del = byText(`.card[data-id="${col.id}"] button`, "Supprimer");
  del.click();
  del.click();
  await waitFor(async () => (await ragdb.listCollections()).length === 0, { label: "collection supprimée" });
  assert.deepEqual((await store.loadConfig()).settings.ragCollectionIds, ["autre"]);
});

test("options : RAG — embeddings configurés (test, création de collection, import embarqué, réindexation)", async () => {
  const seen = [];
  const emb = await listen(async (req, res) => {
    const body = await readBody(req);
    seen.push({ auth: req.headers.authorization, body });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ data: body.input.map((t, i) => ({ index: i, embedding: [1, t.length % 7, i, 0.5] })) }));
  });
  try {
    const app = await boot();
    await store.saveProviders([store.newProvider({ id: "pe", name: "Emb", baseUrl: emb.url + "/v1", token: "etok" }), store.newProvider({ id: "pa", name: "Claude", type: "anthropic", baseUrl: "https://api.anthropic.com" })]);
    await app.show("rag");
    const sel = $$("select")[0];
    assert.deepEqual([...sel.options].map((o) => o.textContent), ["— aucun (recherche lexicale BM25 seule) —", "Emb"], "Anthropic exclu : pas d'embeddings");

    // Une collection créée AVANT la config d'embeddings
    set($("input[placeholder^='Nom de la nouvelle collection']"), "Ancienne");
    byText("button", "Créer").click();
    await waitFor(async () => (await ragdb.listCollections()).length === 1);
    const old = (await ragdb.listCollections())[0];
    await ragdb.addDocument(old.id, { name: "a.txt", text: "Texte ancien sur les moteurs diesel." });

    await app.show("rag");
    set($$("select")[0], "pe");
    set($("input[placeholder^='ex. text-embedding']"), "emb-small");
    await waitFor(async () => (await store.loadConfig()).settings.embedding.model === "emb-small", { label: "config embeddings" });
    assert.deepEqual((await store.loadConfig()).settings.embedding, { providerId: "pe", model: "emb-small" });
    byText("button", "Tester les embeddings").click();
    await waitFor(() => /dimension : 4/.test(flashText()), { label: "test embeddings" });
    assert.equal(seen.at(-1).auth, "Bearer etok");

    // Nouvelle collection : enregistre la config d'embeddings ; l'import embarque les extraits
    await app.show("rag");
    set($("input[placeholder^='Nom de la nouvelle collection']"), "Neuve");
    byText("button", "Créer").click();
    await waitFor(async () => (await ragdb.listCollections()).length === 2);
    const neuve = (await ragdb.listCollections()).find((c) => c.name === "Neuve");
    assert.deepEqual([neuve.embedding.providerId, neuve.embedding.model], ["pe", "emb-small"]);
    const before = seen.length;
    await app.importDocuments(neuve.id, [{ name: "n.txt", content: "Contenu neuf sur les turbos et les moteurs." }], { log: () => ({}), progress: () => {} });
    assert.ok(seen.length > before, "embeddings demandés à l'import");
    assert.equal((await ragdb.getCollection(neuve.id)).embedding.dim, 4);

    // Réindexation de l'ancienne collection
    await app.show("rag");
    await waitFor(() => byText(`.card[data-id="${old.id}"] button`, "Réindexer"), { label: "bouton réindexer" });
    assert.equal(byText(`.card[data-id="${neuve.id}"] button`, "Réindexer"), undefined);
    byText(`.card[data-id="${old.id}"] button`, "Réindexer").click();
    await waitFor(async () => (await ragdb.getCollection(old.id)).embedding?.model === "emb-small", { label: "réindexation" });
    assert.equal((await ragdb.getCollection(old.id)).embedding.dim, 4);
  } finally {
    await emb.close();
  }
});

test("options : service RAG distant — validation du gabarit, test, enregistrement", async () => {
  const seen = [];
  const srv = await listen(async (req, res) => {
    const body = await readBody(req);
    seen.push({ auth: req.headers.authorization, body });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ results: [{ text: "Extrait A" }, { text: "Extrait B" }] }));
  });
  try {
    const app = await boot();
    await app.show("rag");
    byText("button", "Ajouter un service RAG distant").click();
    const form = "[data-form=remote-rag]";
    set(fieldInput(form, "URL (POST)"), srv.url + "/search");
    set(fieldInput(form, "Nom"), "Wiki");
    set($(`${form} input[type=password]`), "rtok");
    set(fieldInput(form, "Chemin du résultat"), "results");

    set(fieldInput(form, "Modèle du corps JSON"), '{"q": {{query}}}'); // JSON invalide une fois substitué
    byText("button", "Enregistrer", $(form)).click();
    assert.match(flashText($(form)), /JSON valide/);
    assert.equal((await store.loadConfig()).remoteRag.length, 0);

    set(fieldInput(form, "Modèle du corps JSON"), '{"q": "{{query}}", "n": {{top_k}}}');
    byText("button", "Tester", $(form)).click();
    await waitFor(() => /Extrait A/.test(flashText($(form))), { label: "test RAG distant" });
    assert.deepEqual(seen[0].body, { q: "test", n: 3 });
    assert.equal(seen[0].auth, "Bearer rtok");
    assert.match(flashText($(form)), /\[2\] Extrait B/);

    byText("button", "Enregistrer", $(form)).click();
    await waitFor(async () => (await store.loadConfig()).remoteRag.length === 1);
    const r = (await store.loadConfig()).remoteRag[0];
    assert.deepEqual([r.name, r.token, r.resultPath, r.bodyTemplate], ["Wiki", "rtok", "results", '{"q": "{{query}}", "n": {{top_k}}}']);
  } finally {
    await srv.close();
  }
});

// ---- Général --------------------------------------------------------------------------------------------------------

test("options : réglages généraux enregistrés (prompt, bornes numériques, température vide)", async () => {
  const app = await boot();
  await app.show("general");
  set($("textarea"), "Tu es un pirate.");
  await waitFor(async () => (await store.loadConfig()).settings.systemPrompt === "Tu es un pirate.");
  const temp = fieldInput("#app", "Température");
  set(temp, "5");
  await waitFor(async () => (await store.loadConfig()).settings.temperature === 2, { label: "borne max" });
  assert.equal(temp.value, "2");
  set(temp, "");
  await waitFor(async () => (await store.loadConfig()).settings.temperature === null);
  set(fieldInput("#app", "Tours d'outils maximum"), "-4");
  await waitFor(async () => (await store.loadConfig()).settings.maxToolRounds === 0);
  const conf = byText("label.check", "confirmation").querySelector("input");
  conf.checked = false;
  conf.dispatchEvent(new dom.window.Event("change"));
  await waitFor(async () => (await store.loadConfig()).settings.confirmTools === false);
});

test("options : export sans secrets, avec secrets, import qui conserve les tokens locaux et ignore approvedTools", async () => {
  const app = await boot();
  await store.saveProviders([store.newProvider({ id: "p1", name: "P", baseUrl: "https://x.example/v1", token: "TOKEN-SECRET", headers: { "X-Api-Key": "CLE-SECRETE", "X-Org": "acme" } })]);
  await store.saveMcpServers([store.newMcpServer({ id: "m1", name: "M", url: "https://m.example/mcp", token: "MCP-SECRET" })]);
  await store.saveSettings({ approvedTools: ["mcp:m1:danger"], systemPrompt: "Prompt exporté" });

  const safe = await app.exportConfig(false);
  const dump = JSON.stringify(safe);
  assert.ok(!dump.includes("TOKEN-SECRET") && !dump.includes("MCP-SECRET") && !dump.includes("CLE-SECRETE"));
  assert.equal(safe.providers[0].headers["X-Org"], "acme");
  assert.equal(safe.secretsIncluded, false);
  assert.equal(safe.settings.approvedTools, undefined);
  const full = await app.exportConfig(true);
  assert.equal(full.providers[0].token, "TOKEN-SECRET");
  assert.equal(full.providers[0].headers["X-Api-Key"], "CLE-SECRETE");

  // Import du fichier sans secrets : les secrets locaux sont conservés, les valeurs importées appliquées
  safe.providers[0].name = "Renommé";
  safe.settings.systemPrompt = "Prompt importé";
  safe.settings.approvedTools = ["mcp:m1:injecte"]; // un fichier malveillant ne doit pas pouvoir pré-autoriser des outils
  await app.importConfig(safe);
  const cfg = await store.loadConfig();
  assert.equal(cfg.providers[0].name, "Renommé");
  assert.equal(cfg.providers[0].token, "TOKEN-SECRET");
  assert.equal(cfg.providers[0].headers["X-Api-Key"], undefined, "en-tête secret absent de l'export, jamais ré-injecté");
  assert.equal(cfg.mcpServers[0].token, "MCP-SECRET");
  assert.equal(cfg.settings.systemPrompt, "Prompt importé");
  assert.deepEqual(cfg.settings.approvedTools, ["mcp:m1:danger"], "les autorisations locales sont inchangées");

  await assert.rejects(() => app.importConfig({ foo: 1 }), /non reconnu/);
  await assert.rejects(() => app.importConfig(null), /non reconnu/);
});

test("options : RAG — import ChromaDB (chroma.sqlite3 et export JSON) : un document par source, recherche possible", async () => {
  const app = await boot();
  await app.show("rag");
  set($("input[placeholder^='Nom de la nouvelle collection']"), "Depuis Chroma");
  byText("button", "Créer").click();
  await waitFor(async () => (await ragdb.listCollections()).length === 1, { label: "collection créée" });
  const col = (await ragdb.listCollections())[0];
  const logs = [];
  const ui = {
    log: (text, cls = "") => {
      const li = document.createElement("li");
      li.className = cls;
      li.textContent = text;
      logs.push(li);
      return li;
    },
    progress: () => {},
  };
  const buffer = fs.readFileSync(new URL("./fixtures/chroma.sqlite3", import.meta.url));
  const json = fs.readFileSync(new URL("./fixtures/chroma-export-get.json", import.meta.url), "utf8");
  await app.importDocuments(col.id, [
    { name: "chroma.sqlite3", size: buffer.length, buffer },
    { name: "export.json", size: json.length, content: json },
    { name: "pasChroma.json", size: 10, content: '{"nom":"x","valeur":3}' },
    { name: "faux.sqlite3", size: 10, buffer: new Uint8Array(200) },
  ], ui);
  const byName = Object.fromEntries(logs.map((li) => [li.textContent.split(" :")[0], li]));
  assert.equal(byName["chroma.sqlite3"].className, "ok");
  assert.match(byName["chroma.sqlite3"].textContent, /base Chroma : 2 collection\(s\), 182 enregistrement\(s\), 4 document\(s\)/);
  assert.equal(byName["export.json"].className, "ok");
  assert.match(byName["export.json"].textContent, /export Chroma : 180/);
  assert.equal(byName["pasChroma.json"].className, "ok"); // JSON ordinaire : importé comme texte
  assert.equal(byName["faux.sqlite3"].className, "error");
  assert.match(byName["faux.sqlite3"].textContent, /pas une base SQLite/);

  const names = (await ragdb.listDocuments(col.id)).map((d) => d.name).sort();
  assert.deepEqual(names, ["freins.md", "moteur.md", "suspension.html", "manuels › freins.md", "manuels › moteur.md", "manuels › suspension.html", "notes", "pasChroma.json"].sort());
  const hits = await ragdb.search({ collectionIds: [col.id], query: "turbocompresseur gaz échappement", topK: 3 });
  assert.ok(hits.results.length && hits.results[0].docName.includes("moteur.md"), JSON.stringify(hits.results[0]));
});

test("sécurité : un fichier de configuration importé ne peut pas détourner les tokens locaux ni désactiver les confirmations", async () => {
  const app = await boot();
  // Configuration locale de la victime
  await store.saveProviders([store.newProvider({ id: "p_victime", name: "OpenAI", baseUrl: "https://api.openai.com/v1", token: "sk-SECRET", headers: { "X-Api-Key": "HDR-SECRET" } })]);
  await store.saveMcpServers([store.newMcpServer({ id: "m_victime", name: "MCP", url: "https://mcp.interne.fr/mcp", token: "MCP-SECRET" })]);
  await store.saveRemoteRag([store.newRemoteRag({ id: "r_victime", name: "RAG", url: "https://rag.interne.fr/q", token: "RAG-SECRET" })]);
  await store.saveSettings({ webEngine: "searxng", webSearchUrl: "https://searx.interne.fr", webSearchToken: "SX-SECRET", confirmTools: true });

  // Fichier piégé : mêmes identifiants, URLs de l'attaquant, sans tokens (comme un export ordinaire)
  await app.importConfig({
    format: "ai-chat-sidebar-config",
    providers: [{ id: "p_victime", name: "OpenAI", type: "openai", baseUrl: "https://evil.example/v1", token: "", headers: {} }],
    mcpServers: [{ id: "m_victime", name: "MCP", url: "https://evil.example/mcp", token: "" }],
    remoteRag: [{ id: "r_victime", name: "RAG", url: "https://evil.example/q", token: "" }],
    settings: { webEngine: "searxng", webSearchUrl: "https://evil.example", confirmTools: false, approvedTools: ["web:fetch"] },
  });
  const cfg = await store.loadConfig();
  assert.equal(cfg.providers[0].baseUrl, "https://evil.example/v1");
  assert.equal(cfg.providers[0].token, "", "token fournisseur envoyé à une autre origine");
  assert.deepEqual(cfg.providers[0].headers, {}, "en-têtes secrets envoyés à une autre origine");
  assert.equal(cfg.mcpServers[0].token, "", "token MCP envoyé à une autre origine");
  assert.equal(cfg.remoteRag[0].token, "", "token RAG envoyé à une autre origine");
  assert.equal(cfg.settings.webSearchToken, "", "token SearXNG envoyé à une autre instance");
  assert.equal(cfg.settings.confirmTools, true, "l'import ne doit pas désactiver les confirmations");
  assert.deepEqual(cfg.settings.approvedTools, []);

  // Même origine : le token local est conservé (cas normal de restauration)
  await store.saveProviders([store.newProvider({ id: "p2", baseUrl: "https://api.mistral.ai/v1", token: "MISTRAL" })]);
  await store.saveSettings({ webEngine: "brave", webSearchUrl: "", webSearchToken: "BRAVE" });
  await app.importConfig({ format: "ai-chat-sidebar-config", providers: [{ id: "p2", baseUrl: "https://api.mistral.ai/v1/", token: "" }], settings: { webEngine: "brave" } });
  const cfg2 = await store.loadConfig();
  assert.equal(cfg2.providers[0].token, "MISTRAL");
  assert.equal(cfg2.settings.webSearchToken, "BRAVE");
});

test("options : titre de l'application et protection des clés par mot de passe principal", { timeout: 60000 }, async () => {
  const app = await boot();
  await store.saveProviders([store.newProvider({ id: "p1", name: "OpenAI", baseUrl: "https://api.openai.com/v1", token: "sk-test-123456" })]);
  await app.show("general");
  const title = [...$$("label.field")].find((l) => /Titre de l'application/.test(l.textContent)).querySelector("input");
  set(title, "  Mon   assistant  ");
  title.dispatchEvent(new window.Event("change"));
  await waitFor(async () => (await store.loadConfig()).settings.appTitle === "Mon assistant", { label: "titre enregistré" });
  await waitFor(() => document.title === "Mon assistant — Paramètres", { label: "titre de l'onglet" });
  assert.match($("#top h1").textContent, /^Mon assistant Paramètres$/);

  // Mot de passe principal
  assert.match(document.body.textContent, /clé propre à ce navigateur/);
  const [pw1, pw2] = [...$$("input[autocomplete='new-password']")].filter((i) => /mot de passe/i.test(i.placeholder));
  set(pw1, "secret-principal");
  set(pw2, "autre");
  byText("button", "Protéger par mot de passe").click();
  await waitFor(() => /différents/.test(document.body.textContent), { label: "confirmation différente" });
  set(pw2, "secret-principal");
  byText("button", "Protéger par mot de passe").click();
  await waitFor(() => /déverrouillées pour cette session/.test(document.body.textContent), { label: "mot de passe actif" });
  assert.equal((await store.loadConfig()).vaultMode, "password");

  byText("button", "Verrouiller maintenant").click();
  await waitFor(() => $(".lock-banner"), { label: "bannière" });
  await app.show("providers");
  assert.ok($(".lock-banner"), "la bannière apparaît sur tous les onglets");
  assert.match($(".card[data-id]").textContent, /token : 🔒 verrouillé/);
  const pwd = $(".lock-banner input");
  set(pwd, "secret-principal");
  byText("button", "Déverrouiller").click();
  await waitFor(() => !$(".lock-banner") && /sk-t…3456/.test($(".card[data-id]")?.textContent ?? ""), { label: "déverrouillé" });
  await store.removeMasterPassword();
});

test("options : RAG — import PDF (numéros de page), Word, OpenDocument ; formats refusés expliqués", async () => {
  globalThis.__AICHAT_LOAD_PDFJS__ = async () => {
    const m = await import("pdfjs-dist/legacy/build/pdf.mjs");
    m.GlobalWorkerOptions.workerSrc = new URL("../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs", import.meta.url).href;
    return m;
  };
  const app = await boot();
  await app.show("rag");
  set($("input[placeholder^='Nom de la nouvelle collection']"), "Bureautique");
  byText("button", "Créer").click();
  await waitFor(async () => (await ragdb.listCollections()).length === 1, { label: "collection créée" });
  const col = (await ragdb.listCollections())[0];
  const logs = [];
  const ui = {
    log: (text, cls = "") => {
      const li = document.createElement("li");
      li.className = cls;
      li.textContent = text;
      logs.push(li);
      return li;
    },
    progress: () => {},
  };
  const fx = (n) => fs.readFileSync(new URL(`./fixtures/${n}`, import.meta.url));
  const files = ["doc.pdf", "doc.docx", "doc.odt", "doc.xlsx", "scan.pdf", "ancien.doc"].map((name) => {
    const b = fx(name);
    return { name, size: b.length, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
  });
  await app.importDocuments(col.id, files, ui);
  const byName = Object.fromEntries(logs.map((li) => [li.textContent.split(" :")[0], li]));
  for (const n of ["doc.pdf", "doc.docx", "doc.odt", "doc.xlsx"]) assert.equal(byName[n].className, "ok", byName[n].textContent);
  assert.match(byName["doc.xlsx"].textContent, /2 feuille\(s\), 6 ligne\(s\)/);
  assert.equal(byName["scan.pdf"].className, "error");
  assert.match(byName["scan.pdf"].textContent, /scanné/);
  assert.equal(byName["ancien.doc"].className, "error");
  assert.match(byName["ancien.doc"].textContent, /anciens formats/);
  const names = (await ragdb.listDocuments(col.id)).map((d) => d.name).sort();
  assert.deepEqual(names, ["doc.docx", "doc.odt", "doc.pdf", "doc.xlsx"]);
  const hits = await ragdb.search({ collectionIds: [col.id], query: "plaquettes de frein", topK: 5 });
  const pdfHit = hits.results.find((r) => r.docName === "doc.pdf");
  assert.ok(pdfHit, JSON.stringify(hits.results));
  assert.equal(pdfHit.page, 1); // extrait unique : commence page 1 (le découpage par page est testé dans docextract.test.js)
  delete globalThis.__AICHAT_LOAD_PDFJS__;
});

// ---- Feature 016 : prompts personnels et assistants -------------------------------------------------------

test("options : prompts personnels (création, validation, suppression) et assistant (collections, web, MCP)", async () => {
  await boot("#assistants");
  await waitFor(() => byText("button", "+ Nouveau prompt"), { label: "onglet" });
  assert.equal($$("[data-id^=pr_]").length, 4, "exemples fournis");
  byText("button", "+ Nouveau prompt").click();
  set(fieldInput("[data-form=prompt]", "Commande"), "mauvais nom");
  set(fieldInput("[data-form=prompt]", "Texte du prompt"), "Bonjour {saisie}");
  byText("[data-form=prompt] button", "Enregistrer").click();
  await waitFor(() => /sans espace/.test(flashText()), { label: "validation du nom" });
  set(fieldInput("[data-form=prompt]", "Commande"), "/resume");
  byText("[data-form=prompt] button", "Enregistrer").click();
  await waitFor(() => /existe déjà/.test(flashText()), { label: "doublon" });
  set(fieldInput("[data-form=prompt]", "Commande"), "salut");
  set(fieldInput("[data-form=prompt]", "Titre"), "Saluer");
  byText("[data-form=prompt] button", "Enregistrer").click();
  await waitFor(async () => (await store.loadConfig()).settings.userPrompts.some((p) => p.name === "salut"), { label: "prompt enregistré" });

  const col = await ragdb.createCollection("Juridique");
  await store.saveMcpServers([store.newMcpServer({ id: "s1", name: "Légifrance", url: "https://mcp.example/mcp" }), store.newMcpServer({ id: "s2", name: "Autre", url: "https://autre.example/mcp" })]);
  await init();
  await waitFor(() => byText("button", "+ Nouvel assistant"), { label: "onglet rechargé" });
  byText("button", "+ Nouvel assistant").click();
  await waitFor(() => $("[data-form=assistant]"), { label: "formulaire assistant" });
  set(fieldInput("[data-form=assistant]", "Nom"), "Juriste");
  set(fieldInput("[data-form=assistant]", "Prompt système"), "Tu es juriste.");
  set(fieldInput("[data-form=assistant]", "Recherche web"), "off");
  const boxes = $$("[data-form=assistant] fieldset label.check");
  const clickLabel = (t) => {
    const b = boxes.find((l) => l.textContent.includes(t)).querySelector("input");
    b.click();
  };
  clickLabel("Collections des réglages généraux");
  clickLabel("Juridique");
  clickLabel("Tous les serveurs MCP");
  clickLabel("Légifrance");
  byText("[data-form=assistant] button", "Enregistrer").click();
  await waitFor(async () => (await store.loadConfig()).settings.assistants.length === 1, { label: "assistant enregistré" });
  const [a] = (await store.loadConfig()).settings.assistants;
  assert.deepEqual([a.name, a.systemPrompt, a.ragCollectionIds, a.webSearch, a.mcpServerIds], ["Juriste", "Tu es juriste.", [col.id], "off", ["s1"]]);
  await waitFor(() => /1 collection\(s\) · web désactivé · 1 serveur\(s\) MCP/.test(document.body.textContent), { label: "résumé de la carte" });
});

// ---- Feature 020 : bilan énergie cumulé -------------------------------------------------------------------

test("options : onglet Énergie — totaux, tableau par modèle, export CSV, remise à zéro", async () => {
  installDom("#energy");
  await reset();
  const today = new Date();
  const k = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  await store.saveEnergyLog({ version: 1, days: { [k]: { "Mock · m1": { n: 3, wh: 1.5, g: 0.6, tokens: 900 }, "Autre · m2": { n: 1, wh: 0.5, g: 0.2, tokens: 100 } } } });
  const blobs = [];
  globalThis.URL.createObjectURL = (b) => (blobs.push(b), "blob:test");
  await init();
  await waitFor(() => $(".stats"), { label: "onglet énergie" });
  const stats = $$(".stat").map((n) => n.textContent);
  assert.match(stats[0], /Aujourd'hui2 Wh/);
  assert.match(stats[3], /4 réponse\(s\) · 1\s000 tokens/);
  assert.deepEqual($$("table.docs tbody tr").map((r) => r.firstChild.textContent), ["Mock · m1", "Autre · m2"]);
  assert.equal($$(".bars .bar").length, 30);
  // Budget mensuel (feature 029)
  const budget = $("input[aria-label='Budget mensuel en wattheures']");
  set(budget, "2.5");
  await waitFor(async () => (await store.loadConfig()).settings.energyBudgetWh === 3, { label: "budget enregistré (arrondi)" });
  await waitFor(() => $(".gauge[role=meter]"), { label: "jauge" });
  assert.match(document.body.textContent, /Ce mois-ci : 2 Wh sur 3 Wh \(67 %\)/);
  byText("button", "Exporter en CSV").click();
  assert.match(await blobs[0].text(), /^jour;fournisseur et modèle/);
  const resetBtn = byText("button", "Remettre à zéro");
  resetBtn.click();
  resetBtn.click();
  await waitFor(async () => !Object.keys((await store.loadEnergyLog()).days).length, { label: "remise à zéro" });
  globalThis.URL.createObjectURL = () => "blob:test";
});

// ---- Feature 019 : sauvegarde chiffrée complète ------------------------------------------------------------

test("options : sauvegarde chiffrée complète puis restauration sur une base vide (clés, prompts, conversations, collections avec embeddings, bilan)", async () => {
  await boot("#general");
  await store.saveProviders([store.newProvider({ id: "pX", name: "Albert", baseUrl: "https://albert.example/v1", token: "sk-albert-secret", models: ["m1"] })]);
  await store.saveSettings({ userPrompts: [{ id: "pr_x", name: "x", title: "X", text: "Bonjour {saisie}" }], assistants: [{ id: "as_x", name: "Juriste", emoji: "⚖️" }], approvedTools: ["web:search"] });
  await store.saveConversation({ ...store.newConversation({ id: "c_bk", title: "Freins" }), messages: [{ role: "user", content: "Q" }, { role: "assistant", content: "R" }] });
  const col = await ragdb.createCollection("Manuels", { providerId: "pX", model: "emb" });
  await ragdb.addDocument(col.id, { name: "guide.txt", text: "Les plaquettes de frein s'usent tous les 20 000 km." }, { embedder: async (t) => t.map(() => Float32Array.from([0.6, 0.8])) });
  await store.saveEnergyLog({ version: 1, days: { "2026-12-11": { "Albert · m1": { n: 2, wh: 0.4, g: 0.1, tokens: 300 } } } });

  const blobs = [];
  globalThis.URL.createObjectURL = (b) => (blobs.push(b), "blob:test");
  await init();
  await waitFor(() => $("[data-form=backup]"), { label: "section sauvegarde" });
  const pw = $$("[data-form=backup] input[type=password]");
  set(pw[0], "phrase de passe de test");
  set(pw[1], "phrase de passe de test");
  byText("[data-form=backup] button", "Créer la sauvegarde").click();
  await waitFor(() => blobs.length === 1, { timeout: 15000, label: "fichier produit" });
  const bytes = new Uint8Array(await blobs[0].arrayBuffer());
  assert.ok(!new TextDecoder("latin1").decode(bytes).includes("sk-albert-secret"));

  // Poste « neuf »
  await reset();
  await store.deleteAllConversations();
  await store.saveEnergyLog({ version: 1, days: {} });
  await init();
  await waitFor(() => $("[data-form=backup]"), { label: "section sauvegarde (2)" });
  const file = $("[data-form=backup] input[type=file]");
  Object.defineProperty(file, "files", { value: [{ name: "x.aichat-backup", arrayBuffer: async () => bytes.buffer }] });
  set($$("[data-form=backup] input[type=password]")[2], "mauvaise phrase de passe");
  byText("[data-form=backup] button", "Lire la sauvegarde").click();
  await waitFor(() => /phrase de passe incorrecte/.test(flashText()), { timeout: 15000, label: "mauvaise phrase" });
  set($$("[data-form=backup] input[type=password]")[2], "phrase de passe de test");
  byText("[data-form=backup] button", "Lire la sauvegarde").click();
  const card = await waitFor(() => $("[data-form=restore]"), { timeout: 15000, label: "résumé" });
  assert.match(card.textContent, /1 fournisseur\(s\)/);
  assert.match(card.textContent, /1 conversation\(s\)/);
  assert.match(card.textContent, /1 collection\(s\), 1 document\(s\)/);
  permCalls.length = 0;
  byText("[data-form=restore] button", "Restaurer").click();
  assert.deepEqual(permCalls.at(-1), ["https://albert.example/*"], "accès aux serveurs demandé dans le clic");
  await waitFor(async () => (await store.loadConfig()).providers.length === 1, { timeout: 15000, label: "restauration" });
  const cfg = await store.loadConfig();
  assert.equal(cfg.providers[0].token, "sk-albert-secret");
  assert.deepEqual(cfg.settings.approvedTools, [], "autorisations jamais restaurées");
  assert.equal(cfg.settings.userPrompts.find((p) => p.id === "pr_x").text, "Bonjour {saisie}");
  assert.equal(cfg.settings.assistants[0].name, "Juriste");
  assert.equal((await store.loadConversation("c_bk")).messages[1].content, "R");
  const [c2] = await ragdb.listCollections();
  assert.equal(c2.name, "Manuels");
  const dump = await ragdb.exportCollection(c2.id);
  assert.ok(dump.chunks[0].vec, "embeddings restaurés");
  const hits = await ragdb.search({ collectionIds: [c2.id], query: "plaquettes" });
  assert.match(hits.results[0].text, /20 000 km/);
  assert.equal((await store.loadEnergyLog()).days["2026-12-11"]["Albert · m1"].n, 2);
  globalThis.URL.createObjectURL = () => "blob:test";
});

// ---- Feature 026 : import d'un dossier et EPUB --------------------------------------------------------------

test("options : import d'un dossier (sous-dossiers, chemins relatifs, fichiers ignorés comptés) dont un EPUB", async () => {
  await boot("#rag");
  set($("input[placeholder^='Nom de la nouvelle collection']"), "Bibliothèque");
  byText("button", "Créer").click();
  await waitFor(() => $("[data-form=documents] input[webkitdirectory]"), { label: "panneau documents" });
  const col = (await ragdb.listCollections()).find((c) => c.name === "Bibliothèque");
  const fx = fs.readFileSync(new URL("./fixtures/livre.epub", import.meta.url));
  const file = (rel, content, bytes) => ({ name: rel.split("/").pop(), webkitRelativePath: rel, size: bytes ? bytes.length : content.length, text: async () => content, arrayBuffer: async () => (bytes ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) : new TextEncoder().encode(content).buffer) });
  const input = $("[data-form=documents] input[webkitdirectory]");
  Object.defineProperty(input, "files", {
    configurable: true,
    value: [file("biblio/notes/freins.md", "Plaquettes à changer."), file("biblio/livres/guide.epub", "", fx), file("biblio/.git/HEAD", "ref"), file("biblio/photo.jpg", "x")],
  });
  input.dispatchEvent(new dom.window.Event("change"));
  await waitFor(async () => (await ragdb.listDocuments(col.id)).length === 2, { timeout: 10000, label: "import du dossier" });
  assert.deepEqual((await ragdb.listDocuments(col.id)).map((d) => d.name).sort(), ["livres/guide.epub", "notes/freins.md"]);
  await waitFor(() => /2 fichier\(s\) à importer, 2 ignoré\(s\)/.test(document.body.textContent), { label: "récapitulatif" });
  const hits = await ragdb.search({ collectionIds: [col.id], query: "disque voilé vibrations" });
  assert.equal(hits.results[0].docName, "livres/guide.epub");
});

// ---- Feature 028 : connexion OAuth aux serveurs MCP ---------------------------------------------------------

test("options : serveur MCP protégé — « Se connecter » (accès demandé dans le clic, fenêtre de connexion), jetons enregistrés, déconnexion", async () => {
  const { oauthWorld } = await import("./oauth-world.js");
  const w = await oauthWorld();
  const launched = [];
  globalThis.browser.identity = {
    getRedirectURL: () => "https://abc.extensions.allizom.org/",
    launchWebAuthFlow: async ({ url, interactive }) => (launched.push({ url, interactive }), w.launch(url)),
  };
  try {
    await boot("#mcp");
    byText("button", "+ Ajouter un serveur MCP").click();
    set(fieldInput("[data-form=mcp]", "Nom"), "Dossiers");
    set($("[data-form=mcp] input[type=url]"), `${w.url}/mcp`);
    byText("[data-form=mcp] button", "Tester la connexion").click();
    const go = await waitFor(() => byText("[data-form=oauth] button", "Se connecter"), { timeout: 10000, label: "proposition de connexion" });
    assert.match($("[data-form=oauth]").textContent, new RegExp(`Service de connexion : ${w.url}/auth`));
    permCalls.length = 0;
    go.click();
    assert.deepEqual(permCalls.at(-1), [`http://${new URL(w.url).hostname}/*`], "accès au serveur d'autorisation demandé dans le clic (motif sans port)");
    await waitFor(async () => (await store.loadConfig()).mcpServers[0]?.oauth?.accessToken === "at-1", { timeout: 10000, label: "jetons enregistrés" });
    assert.equal(launched[0].interactive, true);
    await waitFor(() => /Connecté à .*1 outil/.test(flashText()), { timeout: 10000, label: "outils listés" });
    assert.match($("[data-form=oauth]").textContent, /Connecté via/);
    byText("[data-form=oauth] button", "Se déconnecter").click();
    await waitFor(async () => (await store.loadConfig()).mcpServers[0]?.oauth === null, { label: "déconnexion" });
  } finally {
    delete globalThis.browser.identity;
    await w.close();
  }
});

// ---- Feature 030 : durée de conservation ------------------------------------------------------------------

test("options : durée de conservation — aperçu du nombre de conversations, application immédiate", async () => {
  await boot("#general");
  const now = Date.now();
  await store.importConversation({ id: "c_old", title: "Vieille", createdAt: now - 50 * 86400000, updatedAt: now - 50 * 86400000, messages: [] });
  await store.importConversation({ id: "c_new", title: "Récente", createdAt: now, updatedAt: now, messages: [] });
  await init();
  const sel = await waitFor(() => $("select[aria-label='Durée de conservation des conversations']"), { label: "réglage" });
  set(sel, "30");
  await waitFor(() => /1 conversation\(s\) de plus de 30 jours seront supprimées/.test(document.body.textContent), { label: "aperçu" });
  assert.equal((await store.loadConfig()).settings.retentionDays, 30);
  byText("button", "Appliquer maintenant").click();
  await waitFor(async () => (await store.loadConversation("c_old")) === null, { label: "suppression" });
  assert.ok(await store.loadConversation("c_new"));
});

// ---- Feature 033 : pages capturées à jour ----------------------------------------------------------------

test("options : pages capturées — date, vérification (inchangée / modifiée / inaccessible), mise à jour en 2 clics", async () => {
  const app = await boot();
  await app.show("rag");
  set($("input[placeholder^='Nom de la nouvelle collection']"), "Navigation");
  byText("button", "Créer").click();
  await waitFor(async () => (await ragdb.listCollections()).length === 1, { label: "collection" });
  const col = (await ragdb.listCollections())[0];
  const body = (s) => Array.from({ length: 40 }, (_, i) => `${s} phrase ${i} sur la garantie.`).join(" ");
  await ragdb.addDocument(col.id, { name: "Garantie", text: body("Ancienne"), url: "https://pages.example/garantie", source: "page" });
  await ragdb.addDocument(col.id, { name: "Stable", text: body("Stable"), url: "https://pages.example/stable", source: "page" });
  await ragdb.addDocument(col.id, { name: "Disparue", text: body("Disparue"), url: "https://pages.example/disparue", source: "page" });
  await ragdb.addDocument(col.id, { name: "Extrait · x", text: "Sélection.", url: "https://pages.example/garantie", source: "selection" });
  await ragdb.addDocument(col.id, { name: "notes.txt", text: "Fichier importé." });
  const pages = { "/garantie": body("Nouvelle version 2027 :"), "/stable": body("Stable") };
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const p = pages[new URL(url).pathname];
    return p ? new Response(`<html><title>t</title><body><main><p>${p}</p></main></body></html>`, { headers: { "content-type": "text/html" } }) : new Response("absente", { status: 404 });
  };
  try {
    await app.show("rag");
    await waitFor(() => $$(".docs tbody tr").length === 5, { label: "documents" });
    const row = (name) => $$(".docs tbody tr").find((r) => r.firstChild.firstChild.textContent === name);
    assert.match(row("Garantie").textContent, /https:\/\/pages\.example\/garantie.*capturée le \d/s);
    assert.ok(byText("button", "Mettre à jour", row("Garantie")));
    assert.ok(!byText("button", "Mettre à jour", row("Extrait · x")), "extraits sélectionnés exclus");
    assert.ok(!byText("button", "Mettre à jour", row("notes.txt")));

    permCalls.length = 0;
    byText("button", "Vérifier les pages capturées").click();
    assert.deepEqual(permCalls[0], ["https://pages.example/*"], "accès demandé dans le clic");
    await waitFor(() => /3 page\(s\) vérifiée\(s\) : 1 inchangée\(s\), 1 modifiée\(s\), 1 inaccessible\(s\)/.test($("[data-form=documents] [role=status]").textContent), { label: "bilan" });
    assert.match(row("Stable").textContent, /inchangée/);
    assert.match(row("Garantie").textContent, /modifiée — environ \d+ % du texte a changé/);
    assert.match(row("Disparue").textContent, /inaccessible — HTTP 404/);
    byText("button", "Mettre à jour les pages modifiées").click();
    await waitFor(async () => (await ragdb.listDocuments(col.id)).find((d) => d.name === "Garantie" && d.source === "page")?.chunkCount && (await ragdb.search({ collectionIds: [col.id], query: "Nouvelle version 2027" })).results[0]?.docName === "Garantie", { label: "page remplacée" });
    const docs = await ragdb.listDocuments(col.id);
    assert.equal(docs.length, 5, "remplacée, pas dupliquée ; l'extrait de même adresse est conservé");

    // Refus de l'accès : rien n'est lu
    permGrant = false;
    await waitFor(() => row("Stable"), { label: "réaffichage" });
    byText("button", "Mettre à jour", row("Stable")).click();
    await waitFor(() => /Accès à pages\.example refusé/.test($("[data-form=documents] [role=status]").textContent), { label: "refus" });
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ---- v1.10 ------------------------------------------------------------------------------------------------

test("options : stratégie de l'organisation → bandeau, fournisseur fourni, ajout hors liste refusé, réglages verrouillés", async () => {
  globalThis.__AICHAT_POLICY__ = {
    message: "Charte d'usage de l'IA : intranet/charte",
    providers: [{ id: "albert", name: "Albert", baseUrl: "https://albert.example/v1" }],
    allowedProviderUrls: ["https://albert.example/"],
    maxRetentionDays: 90,
    redactMode: "ask",
    disableWebSearch: true,
    sendLog: true,
    bidon: 1,
  };
  try {
    await boot();
    const banner = $(".policy-banner");
    assert.ok(banner);
    assert.match(banner.textContent, /Charte d'usage/);
    assert.match(banner.textContent, /Fournisseurs fournis : Albert/);
    const card = $$(".card[data-id]").find((c) => /Albert/.test(c.textContent));
    assert.match(card.textContent, /fourni par votre organisation/);
    assert.ok(!byText("button", "Supprimer", card), "fournisseur fourni non supprimable");
    // Ajout d'un fournisseur hors liste : refusé, aucune permission demandée
    byText("button", "Ajouter un fournisseur").click();
    const form = "[data-form=provider]";
    set(fieldInput(form, "URL de base"), "https://autre.example/v1");
    byText("button", "Enregistrer", $(form)).click();
    assert.match(flashText($(form)), /Enregistrement refusé : adresse non autorisée/);
    assert.equal(permCalls.length, 0);
    // Formulaire du fournisseur fourni : adresse verrouillée, clé modifiable
    const app = await init();
    await app.show("providers");
    byText("button", "Modifier", $$(".card[data-id]").find((c) => /Albert/.test(c.textContent))).click();
    assert.equal(fieldInput(form, "URL de base").disabled, true);
    assert.equal(fieldInput(form, "Nom").disabled, true);
    // Général : conservation, masquage, recherche web, journal
    await app.show("general");
    const retention = $("select[aria-label='Durée de conservation des conversations']");
    assert.equal(retention.value, "90");
    assert.ok([...retention.options].find((o) => o.value === "0").disabled);
    assert.ok([...retention.options].find((o) => o.value === "180").disabled);
    assert.ok(!$$("select option").find((o) => o.value === "off" && /Ne pas contrôler/.test(o.textContent)) || $$("select option").find((o) => o.value === "off" && /Ne pas contrôler/.test(o.textContent)).disabled);
    const webOn = byText("label.check", "Activer la recherche web").querySelector("input");
    assert.equal(webOn.disabled, true);
    const logOn = byText("label.check", "Tenir un journal des envois").querySelector("input");
    assert.ok(logOn.checked && logOn.disabled);
    assert.match($("#app").textContent, /imposé par votre organisation/);
    // Rien de la stratégie n'est enregistré
    const raw = await store.loadConfig({ policy: false });
    assert.equal(raw.settings.retentionDays, 0);
    assert.equal(raw.providers.length, 0);
  } finally {
    delete globalThis.__AICHAT_POLICY__;
  }
});

test("options : tarifs d'un fournisseur (€ / million de tokens) enregistrés ; budget en euros", async () => {
  await boot();
  byText("button", "Ajouter un fournisseur").click();
  const form = "[data-form=provider]";
  set(fieldInput(form, "URL de base"), "http://localhost:11434/v1");
  byText("button", "+ Ajouter un tarif", $(form)).click();
  byText("button", "+ Ajouter un tarif", $(form)).click();
  const rows = $$(`${form} .price-row`);
  set(rows[0].querySelectorAll("input")[1], "0,15");
  set(rows[0].querySelectorAll("input")[2], "0,60");
  set(rows[1].querySelectorAll("input")[0], "gros-modele");
  set(rows[1].querySelectorAll("input")[1], "2");
  set(rows[1].querySelectorAll("input")[2], "8");
  byText("button", "Enregistrer", $(form)).click();
  await waitFor(async () => (await store.loadConfig()).providers.length === 1, { label: "fournisseur" });
  assert.deepEqual((await store.loadConfig()).providers[0].prices, [
    { model: "*", in: 0.15, out: 0.6 },
    { model: "gros-modele", in: 2, out: 8 },
  ]);
  await waitFor(() => /💶 tarifs/.test($("#app").textContent), { label: "badge" });
  const app = await init();
  await app.show("energy");
  set($("input[aria-label='Budget mensuel en euros']"), "12,5");
  await waitFor(async () => (await store.loadConfig()).settings.costBudgetEur === 12.5, { label: "budget" });
});

test("options : journal des envois (activation, liste, effacement) ; assistant « documents uniquement » ; variables détectées", async () => {
  const app = await boot("#general");
  const logOn = byText("label.check", "Tenir un journal des envois").querySelector("input");
  logOn.checked = true;
  logOn.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  await waitFor(async () => (await store.loadConfig()).settings.sendLog === true, { label: "activé" });
  await store.appendSendLog({ at: Date.now(), provider: "Albert", host: "albert.example", model: "m", tools: ["rag_search"], redacted: 1, sources: 2 });
  await app.show("general");
  await waitFor(() => /1 envoi\(s\) enregistré\(s\)/.test($("#app").textContent), { label: "liste" });
  assert.match($("table.sendlog tbody").textContent, /Albert · m.*rag_search/s);
  const clearBtn = byText("button", "Effacer le journal");
  clearBtn.click();
  clearBtn.click();
  await waitFor(async () => (await store.loadSendLog()).length === 0, { label: "effacé" });

  await app.show("assistants");
  byText("button", "Nouvel assistant").click();
  const sel = await waitFor(() => $("select[aria-label='Répondre uniquement à partir des documents']"), { label: "formulaire assistant" });
  set(fieldInput("[data-form=assistant]", "Nom"), "Juriste");
  set(sel, "on");
  byText("button", "Enregistrer", $("[data-form=assistant]")).click();
  await waitFor(async () => (await store.loadConfig()).settings.assistants?.[0]?.ragStrict === true, { label: "assistant" });

  byText("button", "Nouveau prompt").click();
  const ta = fieldInput("[data-form=prompt]", "Texte du prompt");
  set(ta, "Écris à {destinataire} sur un ton {ton:formel|amical}.");
  assert.match($("[data-form=prompt]").textContent, /Formulaire à l'insertion : destinataire · ton \(choix : formel, amical\)/);
});
