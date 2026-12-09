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

test("background : menu contextuel créé ; clic → barre latérale ouverte immédiatement, page lue (activeTab), action confiée à la barre latérale", async () => {
  const created = [];
  const opened = [];
  const session = {};
  let onMenu, onInstalled;
  let executeImpl = async () => [{ result: { title: "Page", url: "https://p.example/", selection: "Texte choisi", text: "Tout" } }];
  globalThis.browser = {
    storage: { local: { get: async () => ({}) }, session: { set: async (o) => Object.assign(session, o) }, onChanged: { addListener() {} } },
    action: { setPopup: async () => {}, onClicked: { addListener() {} } },
    sidebarAction: { open: () => (opened.push(Date.now()), Promise.resolve()) },
    menus: { removeAll: async () => {}, create: (o) => created.push(o), onClicked: { addListener: (f) => (onMenu = f) } },
    scripting: { executeScript: (o) => executeImpl(o) },
    runtime: { onStartup: { addListener() {} }, onInstalled: { addListener: (f) => (onInstalled = f) }, getURL: (p) => p, openOptionsPage() {} },
    tabs: { create() {} },
  };
  await import("../background.js?menus");
  onInstalled({ reason: "update" });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(
    created.map((m) => [m.id, m.contexts[0]]),
    [
      ["aichat-explain", "selection"],
      ["aichat-summarize", "selection"],
      ["aichat-translate", "selection"],
      ["aichat-rephrase", "selection"],
      ["aichat-capture-selection", "selection"],
      ["aichat-page-chat", "page"],
      ["aichat-page-summarize", "page"],
      ["aichat-capture-page", "page"],
    ]
  );

  let calls = [];
  executeImpl = async (o) => (calls.push(o), [{ result: { title: "Page", url: "https://p.example/", selection: "Texte choisi", text: "Tout" } }]);
  const done = onMenu({ menuItemId: "aichat-explain", frameId: 0, selectionText: "Texte" }, { id: 4, windowId: 9, title: "Onglet" });
  assert.equal(opened.length, 1, "ouverture synchrone, dans le geste de l'utilisateur");
  await done;
  assert.deepEqual(calls[0], { target: { tabId: 4 }, files: ["/content/extract.js"] });
  assert.equal(session.pendingAction.action, "explain");
  assert.equal(session.pendingAction.windowId, 9);
  assert.equal(session.pendingAction.selection, "Texte choisi");
  assert.equal(session.pendingAction.unreadable, false);

  // Page illisible (about:, lecteur PDF) : la sélection transmise par le menu sert de secours ; cadre ciblé
  executeImpl = async (o) => (calls.push(o), Promise.reject(new Error("Missing host permission")));
  await onMenu({ menuItemId: "aichat-summarize", frameId: 12, selectionText: "Secours", pageUrl: "about:addons" }, { id: 4, windowId: 9 });
  assert.deepEqual(calls.at(-1).target, { tabId: 4, frameIds: [12] });
  assert.equal(session.pendingAction.selection, "Secours");
  assert.equal(session.pendingAction.unreadable, true);
  assert.equal(session.pendingAction.url, "about:addons");

  // Entrée d'une autre extension : ignorée
  assert.equal(onMenu({ menuItemId: "autre" }, { id: 1 }), undefined);
  delete globalThis.browser;
});
