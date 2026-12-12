// Feature 016 : prompts personnels (commandes « / ») et assistants (prompt système, modèle, outils, collections).
import { uid } from "./util.js";
import { fold } from "./history.js";
import { isLocalProvider } from "./redact.js";

/** Adresse locale (localhost, réseau privé, .local) — assistant confidentiel (feature 023). */
export const isLocalUrl = (url) => isLocalProvider({ baseUrl: url });

export const newPrompt = (p = {}) => ({ id: p.id ?? uid("pr_"), name: "", title: "", text: "", ...p });

export const DEFAULT_PROMPTS = [
  newPrompt({ id: "pr_resume", name: "resume", title: "Résumer la page", text: "Résume {page} en 5 points clés, puis indique ce qu'il faut retenir." }),
  newPrompt({ id: "pr_traduire", name: "traduire", title: "Traduire en français", text: "Traduis en français, en gardant la mise en forme :\n\n{saisie}" }),
  newPrompt({ id: "pr_corriger", name: "corriger", title: "Corriger l'orthographe", text: "Corrige l'orthographe, la grammaire et la ponctuation de {sélection}, sans changer le style. Liste ensuite les corrections." }),
  newPrompt({ id: "pr_mail", name: "mail", title: "Rédiger un e-mail", text: "Rédige un e-mail professionnel et courtois (objet + corps) à partir de ces éléments :\n\n{saisie}" }),
];

export const newAssistant = (a = {}) => ({
  id: a.id ?? uid("as_"),
  name: "",
  emoji: "🤖",
  systemPrompt: "",
  providerId: null, // null = fournisseur courant
  model: "",
  ragCollectionIds: null, // null = réglages généraux
  webSearch: "inherit", // "inherit" | "on" | "off"
  mcpServerIds: null, // null = tous les serveurs activés
  localOnly: false, // confidentiel : fournisseurs, outils et embeddings locaux uniquement (feature 023)
  ...a,
});

/** « /nom reste » → { name, rest } (une seule ligne), sinon null. */
export function parseCommand(input) {
  const m = /^\/([^\s/]*)(?:[ \t]+(.*))?$/.exec(String(input ?? ""));
  return m ? { name: m[1], rest: (m[2] ?? "").trim() } : null;
}

/** Prompts proposés pendant la frappe de « /préfixe » (liste fermée dès qu'un espace suit la commande). */
export function matchPrompts(prompts, input) {
  const s = String(input ?? "");
  if (!/^\/[^\s/]*$/.test(s)) return [];
  const q = fold(s.slice(1));
  return (prompts ?? []).filter((p) => p?.name && (fold(p.name).startsWith(q) || (q && fold(p.title).includes(q))));
}

/**
 * Remplace les variables. `{page}` / `{sélection}` ne recopient pas le texte : la page ou la sélection est jointe
 * comme contexte (délimité, données non fiables), exactement comme avec le bouton « Page ».
 */
export function expandPrompt(prompt, { rest = "", now = new Date() } = {}) {
  let attach = null;
  let usedRest = false;
  const text = String(prompt.text ?? "").replace(/\{([^{}\s]+)\}/g, (all, v) => {
    switch (fold(v)) {
      case "date":
        return now.toLocaleDateString("fr-FR", { dateStyle: "long" });
      case "heure":
        return now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
      case "saisie":
        usedRest = true;
        return rest;
      case "page":
        attach = "page";
        return "la page jointe";
      case "selection":
        attach ??= "selection";
        return "l'extrait joint";
      default:
        return all;
    }
  });
  return { text: !usedRest && rest ? `${text}\n\n${rest}` : text, attach };
}

export function activeAssistant(settings) {
  return (settings?.assistants ?? []).find((a) => a.id === settings.activeAssistantId) ?? null;
}

/** Réglages appliqués au tour : l'assistant remplace ce qu'il définit ; il ne touche jamais aux confirmations. */
export function effectiveSettings(settings) {
  const a = activeAssistant(settings);
  if (!a) return settings;
  const s = { ...settings };
  if (a.systemPrompt?.trim()) s.systemPrompt = a.systemPrompt;
  if (Array.isArray(a.ragCollectionIds)) s.ragCollectionIds = [...a.ragCollectionIds];
  if (a.webSearch === "on") Object.assign(s, { webSearchEnabled: true, toolsEnabled: true });
  else if (a.webSearch === "off") s.webSearchEnabled = false;
  if (Array.isArray(a.mcpServerIds)) s.mcpServerIds = [...a.mcpServerIds];
  if (a.localOnly) Object.assign(s, { localOnly: true, webSearchEnabled: false });
  return s;
}

/** Configuration vue par le registre d'outils : réglages effectifs et serveurs MCP de l'assistant. */
export function applyAssistantToConfig(cfg) {
  const settings = effectiveSettings(cfg.settings);
  if (settings === cfg.settings) return cfg;
  const ids = settings.mcpServerIds;
  let mcpServers = Array.isArray(ids) ? (cfg.mcpServers ?? []).filter((s) => ids.includes(s.id)) : cfg.mcpServers;
  let remoteRag = cfg.remoteRag;
  if (settings.localOnly) {
    // Confidentiel : seuls les services à adresse locale restent joignables
    mcpServers = (mcpServers ?? []).filter((s) => isLocalUrl(s.url));
    remoteRag = (remoteRag ?? []).filter((r) => isLocalUrl(r.url));
  }
  return { ...cfg, settings, mcpServers, remoteRag };
}
