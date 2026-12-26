// Feature 035 : configuration imposée par l'organisation. Firefox transmet la section
// `policies.3rdparty.Extensions["hds-support@proton.me"]` de ses stratégies d'entreprise (policies.json, GPO, Intune,
// profils macOS) via browser.storage.managed. La stratégie l'emporte sur les réglages ; elle n'est jamais enregistrée.
import { isLocalProvider } from "./redact.js";
import { WEB_ENGINES } from "./web.js";

const isLocalUrl = (url) => isLocalProvider({ baseUrl: url });
const isHttp = (u) => /^https?:\/\/[^/\s]+/i.test(String(u ?? ""));

/** Lit la stratégie (objet vide hors environnement géré ou en cas d'erreur). */
export async function readPolicy(api = globalThis.browser ?? globalThis.chrome) {
  if (globalThis.__AICHAT_POLICY__) return globalThis.__AICHAT_POLICY__; // tests d'intégration
  try {
    if (!api?.storage?.managed?.get) return {};
    const r = await api.storage.managed.get(null);
    return r && typeof r === "object" ? r : {};
  } catch {
    return {}; // aucune stratégie (cas normal) ou manifeste géré absent
  }
}

/** Règles valides + valeurs refusées (signalées dans les Paramètres). */
export function normalizePolicy(raw) {
  const rules = {};
  const errors = [];
  const src = raw && typeof raw === "object" ? raw : {};
  const bool = (k) => {
    if (!(k in src)) return;
    if (typeof src[k] === "boolean") rules[k] = src[k];
    else errors.push(`${k} : vrai ou faux attendu`);
  };
  const urls = (k) => {
    if (!(k in src)) return;
    const ok = Array.isArray(src[k]) ? src[k].filter(isHttp).map((u) => String(u).trim()) : [];
    if (!Array.isArray(src[k]) || ok.length !== src[k].length) errors.push(`${k} : liste d'adresses http(s) attendue`);
    if (Array.isArray(src[k])) rules[k] = ok; // liste vide = rien d'autorisé
  };
  for (const k of ["localOnly", "disableWebSearch", "disableMcp", "sendLog"]) bool(k);
  urls("allowedProviderUrls");
  urls("allowedMcpUrls");
  if ("allowedWebEngines" in src) {
    const list = Array.isArray(src.allowedWebEngines) ? src.allowedWebEngines.filter((e) => e in WEB_ENGINES) : [];
    if (!Array.isArray(src.allowedWebEngines) || list.length !== src.allowedWebEngines.length) errors.push(`allowedWebEngines : moteurs possibles ${Object.keys(WEB_ENGINES).join(", ")}`);
    if (list.length) rules.allowedWebEngines = list;
    else if (Array.isArray(src.allowedWebEngines)) rules.disableWebSearch = true;
  }
  if ("maxRetentionDays" in src) {
    const n = Number(src.maxRetentionDays);
    if (Number.isInteger(n) && n > 0) rules.maxRetentionDays = n;
    else errors.push("maxRetentionDays : nombre de jours entier positif attendu");
  }
  if ("redactMode" in src) {
    if (src.redactMode === "ask" || src.redactMode === "auto") rules.redactMode = src.redactMode;
    else errors.push("redactMode : « ask » ou « auto » attendu");
  }
  if ("message" in src) {
    if (typeof src.message === "string") rules.message = src.message.slice(0, 500);
    else errors.push("message : texte attendu");
  }
  if ("providers" in src) {
    const list = Array.isArray(src.providers) ? src.providers : [];
    if (!Array.isArray(src.providers)) errors.push("providers : liste attendue");
    rules.providers = [];
    list.forEach((p, i) => {
      if (!p || typeof p.name !== "string" || !p.name.trim() || !isHttp(p.baseUrl)) return errors.push(`providers[${i}] : « name » et « baseUrl » (http/https) obligatoires`);
      const id = `pol_${String(p.id ?? p.name).toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || i}`;
      rules.providers.push({
        id,
        name: p.name.trim().slice(0, 80),
        type: p.type === "anthropic" ? "anthropic" : "openai",
        baseUrl: String(p.baseUrl).trim().replace(/\/+$/, ""),
        models: Array.isArray(p.models) ? p.models.filter((m) => typeof m === "string").slice(0, 200) : null,
        prices: Array.isArray(p.prices) ? p.prices : null,
      });
    });
  }
  return { rules, errors, active: Object.keys(rules).length > 0 || errors.length > 0 };
}

/** Adresse autorisée par une liste de préfixes (absente = tout autorisé). */
export function urlAllowed(url, prefixes) {
  if (!Array.isArray(prefixes)) return true;
  const u = String(url ?? "").trim().toLowerCase();
  return prefixes.some((p) => u.startsWith(String(p).trim().toLowerCase()));
}

/** Motif de blocage d'un fournisseur, ou null. */
export function providerBlock(provider, rules = {}) {
  if (!provider) return null;
  if (provider.managed) return rules.localOnly && !isLocalProvider(provider) ? "adresse distante interdite (confidentiel obligatoire)" : null;
  if (rules.localOnly && !isLocalProvider(provider)) return "adresse distante interdite (confidentiel obligatoire)";
  if (!urlAllowed(provider.baseUrl, rules.allowedProviderUrls)) return "adresse non autorisée par votre organisation";
  return null;
}

export function serviceBlock(url, rules = {}, kind = "mcp") {
  if (rules.localOnly && !isLocalUrl(url)) return "adresse distante interdite (confidentiel obligatoire)";
  if (kind === "mcp" && rules.disableMcp) return "serveurs MCP désactivés par votre organisation";
  if (kind === "mcp" && !urlAllowed(url, rules.allowedMcpUrls)) return "adresse non autorisée par votre organisation";
  return null;
}

/** Réglages contraints par la stratégie (appliqué aussi après l'assistant actif). */
export function clampSettings(settings, rules = {}) {
  if (!rules || !Object.keys(rules).length) return settings;
  const s = { ...settings };
  if (rules.localOnly) Object.assign(s, { localOnly: true, webSearchEnabled: false });
  if (rules.disableWebSearch) s.webSearchEnabled = false;
  if (rules.allowedWebEngines && !rules.allowedWebEngines.includes(s.webEngine)) s.webEngine = rules.allowedWebEngines[0];
  if (rules.maxRetentionDays && (!(s.retentionDays > 0) || s.retentionDays > rules.maxRetentionDays)) s.retentionDays = rules.maxRetentionDays;
  if (rules.redactMode && (s.redactMode === "off" || (rules.redactMode === "auto" && s.redactMode === "ask"))) s.redactMode = rules.redactMode;
  if (rules.sendLog) s.sendLog = true;
  return s;
}

/**
 * Configuration effective : fournisseurs fournis ajoutés (clé et modèles saisis par l'utilisateur conservés),
 * fournisseurs et services marqués `blocked`, réglages contraints, `cfg.policy` renseigné.
 */
export function applyPolicy(cfg, policy) {
  const clean = (list) => (list ?? []).map(({ blocked, managed, ...it }) => it);
  const rules = policy?.rules ?? {};
  let providers = clean(cfg.providers);
  for (const mp of rules.providers ?? []) {
    const i = providers.findIndex((p) => p.id === mp.id);
    const mine = i >= 0 ? providers[i] : { id: mp.id, token: "", headers: {}, models: [], defaultModel: "", enabled: true };
    const merged = { ...mine, name: mp.name, type: mp.type, baseUrl: mp.baseUrl, ...(mp.models && !mine.models?.length ? { models: mp.models } : {}), ...(mp.prices ? { prices: mp.prices } : {}), managed: true, enabled: true };
    if (i >= 0) providers[i] = merged;
    else providers.push(merged);
  }
  providers = providers.map((p) => {
    const why = providerBlock(p, rules);
    return why ? { ...p, blocked: why } : p;
  });
  const mark = (list, kind, urlOf) => clean(list).map((x) => {
    const why = serviceBlock(urlOf(x), rules, kind);
    return why ? { ...x, blocked: why } : x;
  });
  return {
    ...cfg,
    providers,
    mcpServers: mark(cfg.mcpServers, "mcp", (s) => s.url),
    remoteRag: mark(cfg.remoteRag, "rag", (r) => r.url),
    settings: clampSettings({ ...cfg.settings, _policy: rules }, rules),
    policy: policy?.active ? policy : null,
  };
}

/** Règles en clair, pour le bandeau des Paramètres. */
export function describeRules(rules = {}) {
  const out = [];
  if (rules.localOnly) out.push("Confidentiel obligatoire : seuls les fournisseurs et services à adresse locale sont utilisables, sans recherche web.");
  if (rules.allowedProviderUrls) out.push(`Fournisseurs autorisés : ${rules.allowedProviderUrls.join(", ") || "aucun"}.`);
  if (rules.providers?.length) out.push(`Fournisseurs fournis : ${rules.providers.map((p) => p.name).join(", ")} (saisissez votre clé).`);
  if (rules.disableWebSearch) out.push("Recherche web désactivée.");
  else if (rules.allowedWebEngines) out.push(`Moteurs de recherche autorisés : ${rules.allowedWebEngines.map((e) => WEB_ENGINES[e].label).join(", ")}.`);
  if (rules.disableMcp) out.push("Serveurs MCP désactivés.");
  else if (rules.allowedMcpUrls) out.push(`Serveurs MCP autorisés : ${rules.allowedMcpUrls.join(", ") || "aucun"}.`);
  if (rules.maxRetentionDays) out.push(`Conservation des conversations : ${rules.maxRetentionDays} jours au plus.`);
  if (rules.redactMode) out.push(`Données sensibles : contrôle obligatoire avant envoi (${rules.redactMode === "auto" ? "masquage automatique" : "demander"}).`);
  if (rules.sendLog) out.push("Journal des envois obligatoire.");
  return out;
}
