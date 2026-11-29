// background.js : applique le mode d'ouverture (popup / barre latérale) et gère le clic sur le bouton.
import test from "node:test";
import assert from "node:assert/strict";

test("background : setPopup selon openMode, bascule de la barre latérale sinon", async () => {
  const popups = [];
  let stored = { settings: { openMode: "popup" } };
  let clicked;
  const toggles = [];
  globalThis.browser = {
    storage: { local: { get: async () => stored }, onChanged: { addListener: (f) => (globalThis.__onChanged = f) } },
    action: { setPopup: async (o) => popups.push(o.popup), onClicked: { addListener: (f) => (clicked = f) } },
    sidebarAction: { toggle: async () => toggles.push("t") },
    runtime: { onStartup: { addListener() {} }, onInstalled: { addListener() {} }, getURL: (p) => p, openOptionsPage() {} },
    tabs: { create() {} },
  };
  await import("../background.js");
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(popups, ["sidebar/sidebar.html?mode=popup"]);

  stored = { settings: { openMode: "sidebar" } };
  globalThis.__onChanged({ settings: {} }, "local");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(popups.at(-1), "");

  await clicked();
  assert.deepEqual(toggles, ["t"]);
  delete globalThis.browser;
});
