// API WebExtension minimale (browser.*) pour exécuter les pages de l'extension dans un navigateur piloté par Playwright,
// hors du mécanisme d'extensions. Injectée avant les scripts de la page (page.addInitScript).
// - storage.local / storage.session : localStorage partagé entre les pages de l'origine ; storage.onChanged est
//   déclenché dans les autres pages via l'événement « storage » (comme le vrai stockage d'extension).
// - permissions.request : accordé (et journalisé dans window.__e2e.permissions).
// - tabs.create : journalisé dans window.__e2e.opened (aucune navigation, ex. liens mailto:).
// - tabs.query / scripting.executeScript / windows.getCurrent : « onglet actif » simulé ; la page renvoyée par
//   content/extract.js est celle décrite dans window.__e2e.activePage (null = page illisible).
(() => {
  if (globalThis.browser) return;
  const log = (globalThis.__e2e = { permissions: [], opened: [], executed: [], activePage: null });
  const listeners = new Set();
  const PREFIX = { local: "ext.local:", session: "ext.session:" };
  const read = (k) => {
    const v = localStorage.getItem(k);
    return v == null ? undefined : JSON.parse(v);
  };
  const area = (name) => ({
    async get(keys) {
      const p = PREFIX[name];
      const list = keys == null ? Object.keys(localStorage).filter((k) => k.startsWith(p)).map((k) => k.slice(p.length)) : [].concat(typeof keys === "object" && !Array.isArray(keys) ? Object.keys(keys) : keys);
      const out = {};
      for (const k of list) {
        const v = read(p + k);
        if (v !== undefined) out[k] = v;
        else if (keys && typeof keys === "object" && !Array.isArray(keys)) out[k] = keys[k];
      }
      return out;
    },
    async set(obj) {
      const changes = {};
      for (const [k, v] of Object.entries(obj)) {
        changes[k] = { oldValue: read(PREFIX[name] + k), newValue: v };
        localStorage.setItem(PREFIX[name] + k, JSON.stringify(v));
      }
      fire(changes, name);
    },
    async remove(keys) {
      const changes = {};
      for (const k of [].concat(keys)) {
        changes[k] = { oldValue: read(PREFIX[name] + k) };
        localStorage.removeItem(PREFIX[name] + k);
      }
      fire(changes, name);
    },
    async clear() {
      for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX[name])) localStorage.removeItem(k);
    },
  });
  const fire = (changes, name) => queueMicrotask(() => listeners.forEach((f) => f(changes, name)));
  // Changements faits dans une autre page de l'extension
  addEventListener("storage", (e) => {
    if (!e.key) return;
    for (const [name, p] of Object.entries(PREFIX)) {
      if (e.key.startsWith(p)) {
        const k = e.key.slice(p.length);
        fire({ [k]: { oldValue: e.oldValue && JSON.parse(e.oldValue), newValue: e.newValue && JSON.parse(e.newValue) } }, name);
      }
    }
  });
  globalThis.browser = {
    storage: {
      local: area("local"),
      session: area("session"),
      onChanged: { addListener: (f) => listeners.add(f), removeListener: (f) => listeners.delete(f), hasListener: (f) => listeners.has(f) },
    },
    permissions: {
      async request(p) {
        log.permissions.push(p);
        return true;
      },
      async contains() {
        return true;
      },
    },
    runtime: {
      getURL: (p) => new URL("/" + String(p).replace(/^\//, ""), location.origin).href,
      async openOptionsPage() {
        log.opened.push("options");
      },
      id: "e2e@test",
    },
    windows: {
      async getCurrent() {
        return { id: 1 };
      },
    },
    scripting: {
      async executeScript(o) {
        log.executed.push(o);
        if (!log.activePage) throw new Error("Missing host permission for the tab");
        return [{ result: log.activePage }];
      },
    },
    tabs: {
      async query() {
        return [{ id: 42, windowId: 1, active: true }];
      },
      async create({ url }) {
        log.opened.push(url);
        return { id: log.opened.length };
      },
    },
  };
})();
