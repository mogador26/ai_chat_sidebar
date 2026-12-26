// Feature 016 : prompts personnels (commandes « / ») et assistants (prompt système, modèle, outils, collections).
import { uid } from "./util.js";
import { fold } from "./history.js";
import { isLocalProvider } from "./redact.js";
import { clampSettings } from "./policy.js";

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
  return clampSettings(assistantSettings(settings, a), settings._policy); // la stratégie l'emporte (feature 035)
}

function assistantSettings(settings, a) {
  const s = { ...settings };
  if (a.systemPrompt?.trim()) s.systemPrompt = a.systemPrompt;
  if (Array.isArray(a.ragCollectionIds)) s.ragCollectionIds = [...a.ragCollectionIds];
  if (a.webSearch === "on") Object.assign(s, { webSearchEnabled: true, toolsEnabled: true });
  else if (a.webSearch === "off") s.webSearchEnabled = false;
  if (Array.isArray(a.mcpServerIds)) s.mcpServerIds = [...a.mcpServerIds];
  if (a.localOnly) Object.assign(s, { localOnly: true, webSearchEnabled: false });
  if (typeof a.ragStrict === "boolean") s.ragStrict = a.ragStrict; // documents uniquement (feature 036)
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

// ---- Prompts à variables (feature 038) ---------------------------------------------------------------------
// `{nom}` champ, `{nom=défaut}` valeur par défaut, `{nom:a|b|c}` liste de choix, `{nom+}` zone multiligne.
// Les variables prédéfinies ({date}, {heure}, {saisie}, {page}, {sélection}) restent traitées par expandPrompt.
const BUILTIN = new Set(["date", "heure", "saisie", "page", "selection"]);
const VAR_RE = /\{([\p{L}_][\p{L}\p{N}_' -]{0,40}?)(\+)?(?:=([^{}\n]*)|:([^{}\n]*))?\}/gu;

/** Variables à demander, dans l'ordre d'apparition, chacune une fois. */
export function promptVariables(text) {
  const out = new Map();
  for (const m of String(text ?? "").matchAll(VAR_RE)) {
    const name = m[1].trim();
    if (!name || BUILTIN.has(fold(name)) || out.has(fold(name))) continue;
    const options = m[4] != null ? m[4].split("|").map((x) => x.trim()).filter(Boolean) : null;
    out.set(fold(name), {
      name,
      kind: options?.length ? "select" : m[2] ? "textarea" : "text",
      default: m[3] != null ? m[3].trim() : options?.[0] ?? "",
      options: options?.length ? options : null,
    });
  }
  return [...out.values()];
}

/** Remplace les variables demandées par les valeurs saisies (variables prédéfinies inchangées). */
export function fillPrompt(text, values = {}) {
  const byKey = new Map(Object.entries(values).map(([k, v]) => [fold(k), v]));
  return String(text ?? "").replace(VAR_RE, (all, n) => {
    const k = fold(n.trim());
    return BUILTIN.has(k) || !byKey.has(k) ? all : String(byKey.get(k));
  });
}
