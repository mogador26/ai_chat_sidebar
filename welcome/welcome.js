// Page d'accueil (feature 034) : ouverte à la première installation ; explique les catégories de données déclarées à
// Firefox (`data_collection_permissions`). Contenu statique ; ce script applique le titre configuré et gère 2 boutons.
import { loadConfig } from "../lib/storage.js";

const api = globalThis.browser;

export async function init() {
  try {
    const title = (await loadConfig()).settings.appTitle?.trim();
    if (title) {
      for (const n of document.querySelectorAll(".app-title")) n.textContent = title;
      document.title = `${title} — Bienvenue et données transmises`;
    }
  } catch {
    /* titre par défaut */
  }
  document.getElementById("btn-options").addEventListener("click", () => api.runtime.openOptionsPage());
  document.getElementById("btn-chat").addEventListener("click", () => {
    // Appel synchrone dans le clic (exigé par Firefox) ; Android : pas de barre latérale → onglet
    if (api.sidebarAction?.open) api.sidebarAction.open();
    else api.tabs.create({ url: api.runtime.getURL("sidebar/sidebar.html?mode=tab") });
  });
}

if (!globalThis.__AICHAT_NO_AUTOINIT__) init();
