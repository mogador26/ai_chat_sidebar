// Script de fond (event page, Manifest V3). Volontairement minimal :
// toute la logique (chat, outils, RAG) vit dans les pages de l'extension.
const api = typeof browser !== "undefined" ? browser : chrome;

const openInTab = () => api.tabs.create({ url: api.runtime.getURL("sidebar/sidebar.html?mode=tab") });

// Mode d'ouverture choisi dans les paramètres : "sidebar" (défaut) ou "popup".
// En mode popup, Firefox ouvre la page dans une fenêtre flottante et n'envoie plus action.onClicked.
async function applyOpenMode() {
  try {
    const { settings } = await api.storage.local.get("settings");
    const popup = settings?.openMode === "popup" ? "sidebar/sidebar.html?mode=popup" : "";
    await api.action.setPopup({ popup });
    // Titre configurable : info-bulle du bouton et en-tête de la barre latérale
    const title = String(settings?.appTitle || "").trim() || "AI Chat";
    await api.action.setTitle?.({ title });
    await api.sidebarAction?.setTitle?.({ title });
  } catch {
    /* sans importance : le mode barre latérale reste actif */
  }
}
applyOpenMode(); // à chaque réveil de l'event page
api.runtime.onStartup.addListener(applyOpenMode);
api.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.settings) applyOpenMode();
});

// Clic sur le bouton de la barre d'outils (mode barre latérale) : ouvre / ferme la barre latérale.
// Sans barre latérale (Firefox pour Android), le chat s'ouvre dans un onglet.
api.action.onClicked.addListener(async () => {
  if (!api.sidebarAction) return openInTab();
  try {
    await api.sidebarAction.toggle();
  } catch {
    try {
      await api.sidebarAction.open();
    } catch {
      openInTab();
    }
  }
});

// ---- Menu contextuel (clic droit) : sélection et page -------------------------------------------------
// Firefox pour Android n'a pas de menu contextuel d'extension : api.menus est alors absent.
const MENU = [
  { id: "explain", title: "Expliquer", contexts: ["selection"] },
  { id: "summarize", title: "Résumer", contexts: ["selection"] },
  { id: "translate", title: "Traduire en français", contexts: ["selection"] },
  { id: "rephrase", title: "Reformuler", contexts: ["selection"] },
  { id: "capture-selection", title: "Ajouter la sélection à la base documentaire", contexts: ["selection"] },
  { id: "page-chat", title: "Discuter de cette page", contexts: ["page"] },
  { id: "page-summarize", title: "Résumer cette page", contexts: ["page"] },
  { id: "capture-page", title: "Ajouter cette page à la base documentaire", contexts: ["page"] },
];
const MENU_PREFIX = "aichat-";

async function createMenus() {
  if (!api.menus) return;
  try {
    await api.menus.removeAll();
    for (const m of MENU) api.menus.create({ id: MENU_PREFIX + m.id, title: m.title, contexts: m.contexts });
  } catch {
    /* menus indisponibles : les autres fonctions restent utilisables */
  }
}

/**
 * Clic sur une entrée du menu. L'ouverture de la barre latérale doit partir immédiatement (geste de
 * l'utilisateur). La lecture de la page utilise activeTab (accordé par ce clic) : aucune autorisation
 * d'accès aux sites n'est demandée. Le résultat est confié à la barre latérale via storage.session.
 */
function onMenuClicked(info, tab) {
  const action = String(info.menuItemId ?? "");
  if (!action.startsWith(MENU_PREFIX)) return;
  if (api.sidebarAction?.open) api.sidebarAction.open().catch(() => {});
  else openInTab();
  return readAndHandOff(action.slice(MENU_PREFIX.length), info, tab);
}

async function readAndHandOff(action, info, tab) {
  let page = null;
  try {
    const target = { tabId: tab.id };
    if (info.frameId) target.frameIds = [info.frameId];
    const [res] = await api.scripting.executeScript({ target, files: ["/content/extract.js"] }); // chemin absolu (cf. lib/pagecontext.js)
    page = res?.result ?? null;
  } catch {
    page = null; // page interne de Firefox, lecteur PDF, boutique d'extensions… : illisible par une extension
  }
  const selection = String(page?.selection || info.selectionText || "").trim();
  await api.storage.session.set({
    pendingAction: {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      action,
      windowId: tab?.windowId ?? null,
      ts: Date.now(),
      title: page?.title || tab?.title || "",
      url: page?.url || info.pageUrl || tab?.url || "",
      selection,
      text: page?.text || "",
      unreadable: !page,
    },
  });
}

api.menus?.onClicked.addListener(onMenuClicked);
api.runtime.onStartup.addListener(createMenus);

// Première installation : ouvre la page de configuration (fournisseurs, tokens…).
api.runtime.onInstalled.addListener(({ reason }) => {
  applyOpenMode();
  createMenus();
  // Première installation : page d'accueil expliquant les données transmises (feature 034), puis paramètres depuis celle-ci
  if (reason === "install") api.tabs.create({ url: api.runtime.getURL("welcome/welcome.html") });
});
