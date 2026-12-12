// Feature 034 : page d'accueil au premier lancement (données transmises).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";

const html = fs.readFileSync(new URL("../welcome/welcome.html", import.meta.url), "utf8");
const manifest = JSON.parse(fs.readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));

test("accueil : ouverte à l'installation seulement (pas lors d'une mise à jour)", async () => {
  const tabs = [];
  let onInstalled;
  let optionsOpened = 0;
  globalThis.browser = {
    storage: { local: { get: async () => ({}) }, onChanged: { addListener() {} } },
    action: { setPopup: async () => {}, onClicked: { addListener() {} } },
    menus: { removeAll: async () => {}, create() {}, onClicked: { addListener() {} } },
    runtime: { onStartup: { addListener() {} }, onInstalled: { addListener: (f) => (onInstalled = f) }, getURL: (p) => `moz-extension://x/${p}`, openOptionsPage: () => optionsOpened++ },
    tabs: { create: (o) => tabs.push(o.url) },
  };
  await import("../background.js?welcome");
  onInstalled({ reason: "update" });
  assert.deepEqual(tabs, []);
  onInstalled({ reason: "install" });
  assert.deepEqual(tabs, ["moz-extension://x/welcome/welcome.html"]);
  assert.equal(optionsOpened, 0, "les paramètres s'ouvrent depuis la page d'accueil");
  delete globalThis.browser;
});

test("accueil : explique chaque catégorie déclarée dans le manifeste (destinataire, moment)", () => {
  const LABELS = { personalCommunications: "Communications personnelles", authenticationInfo: "Informations d'authentification", websiteContent: "Contenu des sites web" };
  const declared = [...(manifest.browser_specific_settings.gecko.data_collection_permissions.required ?? []), ...(manifest.browser_specific_settings.gecko.data_collection_permissions.optional ?? [])];
  const doc = new JSDOM(html).window.document;
  const rows = [...doc.querySelectorAll("tbody tr")].map((r) => r.querySelector("th").textContent.trim());
  for (const d of declared) {
    assert.ok(LABELS[d], `catégorie « ${d} » déclarée sans explication prévue : complétez welcome.html et ce test`);
    assert.ok(rows.includes(LABELS[d]), `« ${LABELS[d]} » absente de la page d'accueil`);
  }
  assert.equal(rows.length, declared.length, "la page n'annonce pas de catégorie non déclarée");
  assert.match(doc.body.textContent, /aucune télémétrie/i);
  assert.ok(!/<script(?![^>]*src=)/i.test(html), "aucun script en ligne (CSP)");
});

test("accueil : titre configuré appliqué, boutons paramètres et chat (onglet si pas de barre latérale)", async () => {
  const dom = new JSDOM(html, { url: "moz-extension://x/welcome/welcome.html" });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  const calls = [];
  const stored = { settings: { appTitle: "Assistant DGFiP" } };
  globalThis.browser = {
    storage: { local: { get: async (k) => (k == null ? stored : Object.fromEntries([].concat(k).filter((x) => x in stored).map((x) => [x, stored[x]]))), set: async () => {} }, session: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {} } },
    runtime: { openOptionsPage: () => calls.push("options"), getURL: (p) => `moz-extension://x/${p}` },
    tabs: { create: (o) => calls.push(o.url) },
  };
  globalThis.__AICHAT_NO_AUTOINIT__ = true;
  const { init } = await import("../welcome/welcome.js");
  await init();
  assert.equal(document.querySelector("h1").textContent, "Bienvenue dans Assistant DGFiP");
  assert.match(document.title, /^Assistant DGFiP/);
  document.getElementById("btn-options").click();
  document.getElementById("btn-chat").click();
  assert.deepEqual(calls, ["options", "moz-extension://x/sidebar/sidebar.html?mode=tab"]);
  globalThis.browser.sidebarAction = { open: () => calls.push("sidebar") };
  document.getElementById("btn-chat").click();
  assert.equal(calls.at(-1), "sidebar");
  delete globalThis.__AICHAT_NO_AUTOINIT__;
  delete globalThis.browser;
});
