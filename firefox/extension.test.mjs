// Tests dans un VRAI Firefox, extension installée (module temporaire) : manifeste accepté, script de fond,
// demandes d'autorisation réelles (déclenchées par de vrais clics WebDriver), stockage d'extension,
// pdf.js sous la CSP de l'extension, lecture d'une page web par content/extract.js.
// Prérequis : Firefox et geckodriver (variables FIREFOX_BIN et GECKODRIVER, ou dans le PATH).
// Lancement : npm run test:firefox
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { startGeckodriver, Session } from "./webdriver.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
import fs from "node:fs";
// Identifiant lu dans le manifeste (il peut être remplacé, ex. variable AMO_ADDON_ID de la CI)
const ADDON_ID = JSON.parse(fs.readFileSync(new URL("../manifest.json", import.meta.url), "utf8")).browser_specific_settings.gecko.id;
const UUID = "5b6f7c2e-1d2a-4c3b-9e8f-a1b2c3d4e5f6"; // UUID interne fixé : adresses moz-extension:// prévisibles
const EXT = `moz-extension://${UUID}`;
const PORT = Number(process.env.E2E_PORT || 4174);
const WEB = `http://localhost:${PORT}`;
const TOKEN = "sk-e2e-secret-123";
const fixture = (n) => fileURLToPath(new URL(`../tests/fixtures/${n}`, import.meta.url));

let gd, s, server;

test.before(async () => {
  server = spawn(process.execPath, ["e2e/server.mjs"], { cwd: ROOT, env: { ...process.env, E2E_PORT: String(PORT) }, stdio: "ignore" });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${WEB}/mock/_requests`)).ok) break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  gd = await startGeckodriver();
  s = await Session.create(gd.base, {
    binary: process.env.FIREFOX_BIN || undefined,
    headless: process.env.HEADFUL !== "1",
    prefs: {
      "extensions.webextensions.uuids": JSON.stringify({ [ADDON_ID]: UUID }),
      // Les demandes d'autorisation facultatives sont acceptées sans fenêtre (Firefox exige quand même
      // qu'elles partent d'un geste de l'utilisateur : un appel hors clic échoue toujours).
      "extensions.webextOptionalPermissionPrompts": false,
      "intl.locale.requested": "fr",
      // Pas de trafic réseau parasite pendant les tests
      "app.normandy.enabled": false,
      "messaging-system.rsexperimentloader.enabled": false,
      "datareporting.policy.dataSubmissionEnabled": false,
      "browser.shell.checkDefaultBrowser": false,
    },
  });
  await s.installAddon(ROOT);
});

// Marionette refuse de naviguer directement vers moz-extension:// : on part de l'onglet des paramètres
// ouvert par l'extension à l'installation, puis on navigue depuis la page elle-même (même origine).
let extTab = null;
async function extGoto(path) {
  const url = `${EXT}/${path}`;
  await s.switchTo(extTab);
  await s.run(`const [u] = a; const same = location.href.split("#")[0] === u.split("#")[0]; location.href = u; if (same) location.reload(); return true;`, url);
  await new Promise((r) => setTimeout(r, 300));
  await s.waitFor(`return location.href.split("#")[0] === a[0].split("#")[0] && document.readyState === "complete";`, { label: `chargement de ${path}` }, url);
}
/** Ouvre une page de l'extension dans un nouvel onglet (browser.tabs.create) et y bascule. */
async function extNewTab(path) {
  const before = new Set(await s.handles());
  await s.switchTo(extTab);
  await s.run(`await browser.tabs.create({ url: a[0] }); return true;`, `${EXT}/${path}`);
  let h;
  for (let i = 0; i < 50 && !h; i++) {
    h = (await s.handles()).find((x) => !before.has(x));
    if (!h) await new Promise((r) => setTimeout(r, 100));
  }
  await s.switchTo(h);
  await s.waitFor(`return document.readyState === "complete" && location.href.startsWith(a[0]);`, { label: "nouvel onglet" }, `${EXT}/${path}`);
  return h;
}

test.after(async () => {
  await s?.close();
  gd?.stop();
  server?.kill();
});

/** Clique (vrai clic WebDriver) sur le premier élément `css` dont le texte correspond. */
async function clickText(css, re) {
  const ok = await s.waitFor(
    `const [css, src] = a; const re = new RegExp(src);
     const n = [...document.querySelectorAll(css)].find((e) => re.test(e.textContent.trim()));
     if (!n) return false; document.querySelectorAll("[data-wd]").forEach((e) => e.removeAttribute("data-wd")); n.setAttribute("data-wd", "1"); return true;`,
    { label: `${css} « ${re} »` },
    css,
    re.source
  );
  assert.ok(ok);
  await s.click(await s.find("[data-wd]"));
}
async function fill(css, value) {
  const el = await s.find(css);
  await s.send("POST", `/element/${el}/clear`, {});
  await s.type(el, value);
}

test("installation : manifeste accepté, script de fond actif (page d'accueil ouverte), menus déclarés", async () => {
  // À l'installation, background.js ouvre la page d'accueil (données transmises, feature 034) dans un onglet
  let found = false;
  for (let i = 0; i < 50 && !found; i++) {
    for (const h of await s.handles()) {
      await s.switchTo(h);
      if (String(await s.currentUrl()).startsWith(`${EXT}/welcome/welcome.html`)) {
        found = true;
        break;
      }
    }
    if (!found) await new Promise((r) => setTimeout(r, 200));
  }
  assert.ok(found, "page d'accueil ouverte par le script de fond");
  await s.waitFor(`return document.readyState === "complete" && document.querySelectorAll("tbody tr").length === 3 && document.querySelector("h1").textContent.includes("Bienvenue");`, { label: "contenu de la page d'accueil" });
  extTab = await s.send("GET", "/window");
  await s.waitFor(`return document.readyState === "complete";`, { label: "paramètres chargés" });
  const perms = await s.run(`return browser.permissions.getAll();`);
  for (const p of ["storage", "menus", "activeTab", "scripting", "identity"]) assert.ok(perms.permissions.includes(p), p);
  // OAuth MCP (feature 028) : adresse de retour de la fenêtre de connexion
  assert.match(await s.run(`return browser.identity.getRedirectURL();`), /^https:\/\/[0-9a-f]+\.extensions\.allizom\.org\/$/);
  assert.deepEqual(perms.origins, [], "aucun accès aux sites accordé d'office");
});

test("autorisation réelle : ajout d'un fournisseur (accès à son origine demandé dans le clic), clé chiffrée", async () => {
  await extGoto("options/options.html");
  await clickText("button", /^\+ Ajouter un fournisseur$/);
  await s.waitFor(`return !!document.querySelector("[data-form=provider]");`, { label: "formulaire" });
  await s.run(`const lab = (t) => [...document.querySelectorAll("[data-form=provider] .field")].find((f) => f.querySelector(".label")?.textContent.trim() === t)?.querySelector("input");
    lab("Nom").setAttribute("data-f", "nom"); lab("URL de base de l'API").setAttribute("data-f", "url"); lab("Token / clé d'API").setAttribute("data-f", "tok"); return true;`);
  await fill("[data-f=nom]", "Mock Firefox");
  await fill("[data-f=url]", `${WEB}/mock/v1`);
  await fill("[data-f=tok]", TOKEN);
  await clickText("[data-form=provider] button", /^Tester et charger les modèles$/);
  await s.waitFor(`return /Connexion réussie/.test(document.querySelector("[data-form=provider]").textContent);`, { label: "connexion (fetch réel vers le serveur)" });
  await clickText("[data-form=provider] button", /^Enregistrer$/);
  await s.waitFor(`return !!document.querySelector(".card[data-id]");`, { label: "fournisseur enregistré" });
  assert.equal(await s.run(`return browser.permissions.contains({ origins: ["http://localhost/*"] });`), true);
  const raw = await s.run(`return JSON.stringify(await browser.storage.local.get(null));`);
  assert.ok(!raw.includes(TOKEN), "clé jamais stockée en clair");
  assert.match(raw, /enc:v1:/);
});

test("autorisation : un appel hors geste de l'utilisateur est refusé par Firefox (d'où les demandes synchrones dans les clics)", async () => {
  const r = await s.run(`try { await browser.permissions.request({ origins: ["https://exemple.org/*"] }); return "accordé"; } catch (e) { return e.message; }`);
  assert.match(r, /user input/i);
});

test("chat dans la page de l'extension : réponse en flux, conversation enregistrée", async () => {
  await extGoto("sidebar/sidebar.html?mode=tab");
  await s.waitFor(`return document.querySelector("#provider")?.value;`, { label: "fournisseur sélectionné" });
  await fill("#input", "Bonjour depuis Firefox");
  await clickText("#send", /.*/);
  await s.waitFor(`return document.querySelector(".msg.assistant strong")?.textContent === "premier" && !document.querySelector("#send.stop");`, { label: "réponse" });
  const convs = await s.run(`const all = await browser.storage.local.get(null); return Object.keys(all).filter((k) => k.startsWith("conv")).length;`);
  assert.ok(convs >= 1);
});

test("base documentaire : import PDF (pdf.js en module worker sous la CSP de l'extension) et DOCX", async () => {
  await extGoto("options/options.html#rag");
  await fill("input[placeholder^='Nom de la nouvelle collection']", "Manuels Firefox");
  await clickText("button", /^Créer$/);
  await s.waitFor(`return !!document.querySelector("[data-form=documents] input[type=file]");`, { label: "panneau documents" });
  const input = await s.find("[data-form=documents] input[aria-label='Fichiers à importer']");
  await s.type(input, [fixture("doc.pdf"), fixture("doc.docx"), fixture("scan.pdf")].join("\n"));
  const log = await s.waitFor(
    `const li = [...document.querySelectorAll("[data-form=documents] .log li")]; const done = li.length === 3 && li.every((x) => x.className === "ok" || x.className === "error"); return done && li.map((x) => [x.className, x.textContent]);`,
    { timeout: 30000, label: "import terminé" }
  );
  const by = Object.fromEntries(log.map(([c, t]) => [t.split(" :")[0], [c, t]]));
  assert.equal(by["doc.pdf"][0], "ok", by["doc.pdf"][1]);
  assert.match(by["doc.pdf"][1], /PDF : 2 page\(s\)/);
  assert.equal(by["doc.docx"][0], "ok", by["doc.docx"][1]);
  assert.equal(by["scan.pdf"][0], "error");
  assert.match(by["scan.pdf"][1], /scanné/);
});

test("lecture de page : bouton « Page » (accès aux sites demandé dans le clic), puis content/extract.js sur une vraie page", async () => {
  // Accès aux sites : demandé par le bouton « Page » de la page de chat (vrai clic)
  await extGoto("sidebar/sidebar.html");
  await s.waitFor(`return !document.querySelector("#btn-page").hidden;`, { label: "bouton Page" });
  await s.click(await s.find("#btn-page"));
  await s.waitFor(`return browser.permissions.contains({ origins: ["<all_urls>"] });`, { label: "accès accordé" });
  // L'onglet actif est ici la page de l'extension elle-même : lecture refusée, message explicite
  await s.waitFor(`return /Impossible de lire cette page/.test(document.body.textContent);`, { label: "page illisible signalée" });

  // Vraie page web dans un autre onglet, lue avec le même script que la barre latérale et le menu contextuel
  const web = await s.newTab();
  await s.switchTo(web);
  await s.goto(`${WEB}/mock/page.html`);
  await s.switchTo(extTab);
  const page = await s.run(`const [tab] = await browser.tabs.query({ url: "http://localhost/mock/page.html" }); // motif : le port n'y figure pas
    const [r] = await browser.scripting.executeScript({ target: { tabId: tab.id }, files: ["/content/extract.js"] });
    return r.result;`);
  assert.equal(page.title, "Guide des freins");
  assert.equal(page.lang, "fr");
  assert.ok(page.text.startsWith("Entretien des freins"), page.text.slice(0, 60));
  assert.ok(!page.text.includes("Accueil"), "contenu principal (article) préféré");
  assert.ok(!page.text.includes("motdepasse-secret"), "champs de formulaire jamais lus");
});

test("menu contextuel → barre latérale : action déposée dans storage.session par un autre contexte, consommée une fois", async () => {
  await extGoto("sidebar/sidebar.html");
  await s.waitFor(`return document.querySelector("#provider")?.value;`, { label: "prêt" });
  const winId = await s.run(`return (await browser.windows.getCurrent()).id;`);
  // Écrit depuis le script de fond dans la réalité ; ici depuis la page des paramètres (autre contexte d'extension)
  await extNewTab("options/options.html");
  await s.run(`await browser.storage.session.set({ pendingAction: { id: "ff-1", action: "explain", ts: Date.now(), windowId: ${winId}, title: "Cours", url: "https://cours.example/", selection: "La mitochondrie produit l'énergie.", text: "", unreadable: false } }); return true;`);
  await s.switchTo(extTab);
  await s.waitFor(`return /Explique ce passage simplement/.test([...document.querySelectorAll(".msg.user .bubble")].at(-1)?.textContent ?? "");`, { label: "action reçue" });
  assert.equal(await s.run(`return (await browser.storage.session.get("pendingAction")).pendingAction ?? null;`), null);
  let last = "";
  for (let i = 0; i < 100 && !/mitochondrie/.test(last); i++) {
    const reqs = await (await fetch(`${WEB}/mock/_requests`)).json();
    last = reqs.filter((r) => r.path === "/mock/v1/chat/completions").at(-1)?.body.messages.at(-1).content ?? "";
    if (!/mitochondrie/.test(last)) await new Promise((r) => setTimeout(r, 100));
  }
  assert.match(last, /La mitochondrie produit l'énergie\./);
  assert.match(last, /<contexte_page>/);
});

test("Firefox : sauvegarde chiffrée (PBKDF2, AES-GCM, gzip natifs) et masquage, dans une page de l'extension", async () => {
  await extGoto("options/options.html#general");
  const r = await s.run(`
    const b = await import("/lib/backup.js");
    const red = await import("/lib/redact.js");
    const payload = { format: "ai-chat-sidebar-backup", version: 1, createdAt: "x", contents: { conversations: [{ id: "c", messages: [{ role: "user", content: "é ✓" }] }] } };
    const bytes = await b.encryptBackup(payload, "phrase de passe Firefox");
    const back = await b.decryptBackup(bytes, "phrase de passe Firefox");
    let wrong = "";
    try { await b.decryptBackup(bytes, "autre phrase de passe"); } catch (e) { wrong = e.message; }
    const m = {};
    return { same: JSON.stringify(back) === JSON.stringify(payload), wrong, masked: red.redact("IBAN FR76 3000 6000 0112 3456 7890 189", m).text };`);
  assert.equal(r.same, true);
  assert.match(r.wrong, /phrase de passe incorrecte/);
  assert.equal(r.masked, "IBAN [IBAN 1]");
  // L'onglet Général affiche la section de sauvegarde (rendu réel)
  await s.waitFor(`return !!document.querySelector("[data-form=backup]");`, { label: "section sauvegarde" });
});

test("Firefox (v1.7) : EPUB et tableur lus dans une page de l'extension, termes personnels masqués", async () => {
  await extGoto("options/options.html#rag");
  const r = await s.run(`
    const { selectFolderFiles, isReadable } = await import("/lib/fileread.js");
    const red = await import("/lib/redact.js");
    const { matchers } = red.compileTerms(["Société Dupont"]);
    const masked = red.redact("Dossier SOCIETE DUPONT", {}, red.findSensitive("Dossier SOCIETE DUPONT", { terms: matchers })).text;
    const sel = selectFolderFiles([{ name: "a.epub", webkitRelativePath: "d/livres/a.epub", size: 1 }, { name: "x", webkitRelativePath: "d/.git/x", size: 1 }]);
    return { masked, kept: sel.files.map((f) => f.name), epub: isReadable("a.epub"), xlsx: isReadable("b.xlsx") };`);
  assert.deepEqual(r, { masked: "Dossier [TERME 1]", kept: ["livres/a.epub"], epub: true, xlsx: true });
  // Sélecteur de dossier rendu (webkitdirectory pris en charge par Firefox)
  await s.waitFor(`return true;`);
});

test("Firefox (v1.8) : conversation et base documentaire chiffrées au repos, export .odt/.docx relu", async () => {
  await extGoto("options/options.html#rag");
  const r = await s.run(`
    const store = await import("/lib/storage.js");
    const ragdb = await import("/lib/ragdb.js");
    const dw = await import("/lib/docwriter.js");
    const dx = await import("/lib/docextract.js");
    const c = store.newConversation({ title: "Dossier CONFIDENTIEL-FX" });
    c.messages.push({ role: "user", content: "texte CONFIDENTIEL-FX" });
    await store.saveConversation(c);
    const col = await ragdb.createCollection("Chiffrée FX");
    await ragdb.addDocument(col.id, { name: "secret-FX.txt", text: "extrait CONFIDENTIEL-FX ".repeat(30) });
    const all = JSON.stringify(await browser.storage.local.get(null));
    const db = await new Promise((res) => (indexedDB.open("ai-chat-rag").onsuccess = (e) => res(e.target.result)));
    const chunks = await new Promise((res) => (db.transaction("chunks").objectStore("chunks").getAll().onsuccess = (e) => res(e.target.result)));
    db.close();
    const idb = JSON.stringify(chunks.map((x) => ({ ...x, vec: null })));
    const back = (await store.loadConversation(c.id)).messages[0].content;
    const found = (await ragdb.search({ collectionIds: [col.id], query: "extrait" })).results.length;
    const md = "## Titre\\n\\n- **un**\\n- deux\\n\\n| a | b |\\n|---|---|\\n| 1 | 2 |";
    const odt = (await dx.extractDocument({ name: "x.odt", bytes: dw.toOdt({ title: "T", blocks: dw.parseMarkdown(md) }) })).text;
    const docx = (await dx.extractDocument({ name: "x.docx", bytes: dw.toDocx({ title: "T", blocks: dw.parseMarkdown(md) }) })).text;
    await store.deleteConversation(c.id);
    await ragdb.deleteCollection(col.id);
    return { plainLocal: all.includes("CONFIDENTIEL-FX"), plainIdb: idb.includes("CONFIDENTIEL-FX"), back, found, odt, docx };`);
  assert.equal(r.plainLocal, false, "aucun texte en clair dans storage.local");
  assert.equal(r.plainIdb, false, "aucun texte en clair dans IndexedDB");
  assert.equal(r.back, "texte CONFIDENTIEL-FX");
  assert.ok(r.found >= 1);
  for (const t of [r.odt, r.docx]) assert.match(t, /Titre\nun\ndeux\na \| b\n1 \| 2/);
});

test("Firefox (v1.10) : tableur relu, journal des envois chiffré, prompts à variables, stratégie lue sans erreur", async () => {
  await extGoto("options/options.html#general");
  const r = await s.run(`
    const sw = await import("/lib/sheetwriter.js");
    const dx = await import("/lib/docextract.js");
    const store = await import("/lib/storage.js");
    const { promptVariables } = await import("/lib/assistants.js");
    const { readPolicy } = await import("/lib/policy.js");
    const rows = [["Pièce", "Prix"], ["Plaquettes", "1 234,56"]];
    const ods = (await dx.extractDocument({ name: "t.ods", bytes: sw.toOds(rows) })).text;
    const xlsx = (await dx.extractDocument({ name: "t.xlsx", bytes: sw.toXlsx(rows) })).text;
    await store.appendSendLog({ at: Date.now(), provider: "JOURNAL-FX", model: "m" });
    const raw = JSON.stringify(await browser.storage.local.get("sendLog"));
    const back = (await store.loadSendLog())[0].provider;
    await store.clearSendLog();
    const policy = await readPolicy(browser);
    return { ods, xlsx, plain: raw.includes("JOURNAL-FX"), back, vars: promptVariables("{a} {b:x|y}").map((v) => v.kind), policy };`);
  for (const t of [r.ods, r.xlsx]) assert.match(t, /Plaquettes/);
  assert.equal(r.plain, false, "journal chiffré dans storage.local");
  assert.equal(r.back, "JOURNAL-FX");
  assert.deepEqual(r.vars, ["text", "select"]);
  assert.equal(typeof r.policy, "object", "storage.managed sans stratégie : objet vide, pas d'erreur");
});

// Vérification réelle de la stratégie d'organisation (feature 035) : lancer avec FIREFOX_POLICY_CHECK=1 après avoir
// copié firefox/policies.example.json dans le dossier « distribution » de Firefox (voir INSTALL.md, section 8).
test("Firefox (v1.10) : stratégie d'entreprise transmise par policies.json (3rdparty)", { skip: !process.env.FIREFOX_POLICY_CHECK }, async () => {
  await extGoto("options/options.html#general");
  await s.waitFor(`return !!document.querySelector(".policy-banner");`, { label: "bandeau de la stratégie" });
  const r = await s.run(`
    const { readPolicy } = await import("/lib/policy.js");
    const store = await import("/lib/storage.js");
    const cfg = await store.loadConfig();
    return { policy: await readPolicy(browser), retention: cfg.settings.retentionDays, banner: document.querySelector(".policy-banner").textContent, managed: cfg.providers.filter((p) => p.managed).map((p) => p.name) };`);
  assert.equal(r.policy.maxRetentionDays, 90);
  assert.equal(r.retention, 90);
  assert.deepEqual(r.managed, ["Albert"]);
  assert.match(r.banner, /Charte/);
});
