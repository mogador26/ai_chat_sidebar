// Accès à browser.storage.local (avec repli mémoire pour les tests Node).
import { uid } from "./util.js";
import * as vault from "./vault.js";

import { DEFAULT_PROMPTS } from "./assistants.js";
import { addToLog, newBudgetAlerts, monthWh, newCostAlerts, monthEur } from "./energylog.js";
import { makeEntry, pruneLog } from "./sendlog.js";
import { readPolicy, normalizePolicy, applyPolicy, clampSettings } from "./policy.js";
const api = globalThis.browser ?? globalThis.chrome;

function memoryArea() {
  const m = new Map();
  return {
    async get(keys) {
      if (keys == null) return Object.fromEntries(m);
      const list = typeof keys === "string" ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
      const out = {};
      for (const k of list) {
        if (m.has(k)) out[k] = structuredClone(m.get(k));
        else if (keys && typeof keys === "object" && !Array.isArray(keys)) out[k] = keys[k];
      }
      return out;
    },
    async set(obj) {
      for (const [k, v] of Object.entries(obj)) m.set(k, structuredClone(v));
    },
    async remove(keys) {
      for (const k of [].concat(keys)) m.delete(k);
    },
  };
}

const area = api?.storage?.local ?? memoryArea();

export const DEFAULT_SETTINGS = {
  activeProviderId: null,
  activeModel: "",
  modelByProvider: {}, // dernier modèle utilisé par fournisseur
  systemPrompt: "Tu es un assistant utile et concis. Réponds dans la langue de l'utilisateur.",
  temperature: null, // null = valeur par défaut du serveur
  maxTokens: 4096, // utilisé par l'API Anthropic (obligatoire)
  maxToolRounds: 8,
  maxToolResultChars: 20000,
  toolsEnabled: true,
  confirmTools: true,
  disabledTools: [], // clés d'approbation d'outils désactivés
  approvedTools: [], // clés d'approbation "toujours autoriser"
  ragCollectionIds: [], // collections locales actives dans le chat
  ragAutoInject: false,
  ragCaptureCollectionId: "", // collection des pages / extraits ajoutés depuis le navigateur ("" = « Navigation », créée au besoin)
  ragTopK: 5,
  ragChunkSize: 1000,
  ragChunkOverlap: 150,
  embedding: { providerId: null, model: "" },
  // Recherche web (outils web_search / web_fetch)
  webSearchEnabled: false,
  webEngine: "duckduckgo", // duckduckgo | searxng | brave
  webSearchUrl: "", // instance SearXNG
  webSearchToken: "", // clé API (Brave) ou jeton SearXNG
  webMaxResults: 5,
  webFetchEnabled: true, // autorise aussi la lecture du contenu des pages
  // Limite de débit (HTTP 429) : attente avant de proposer la relance
  rateLimitWaitSec: 180,
  rateLimitAutoRetry: false, // relancer automatiquement à la fin de l'attente (3 fois au plus)
  // Indicateur énergie / CO2 sous chaque réponse
  userPrompts: DEFAULT_PROMPTS, // commandes « / » (feature 016)
  assistants: [], // assistants (feature 016)
  activeAssistantId: null,
  autoCompact: true, // longues conversations : résumé des anciens échanges près de la limite (feature 017)
  compactThreshold: 0.8,
  contextWindow: 0, // 0 = limite connue du modèle, sinon 32 000
  retentionDays: 0, // durée de conservation des conversations en jours, 0 = illimitée (feature 030)
  energyBudgetWh: 0, // budget énergie mensuel en Wh, 0 = aucun (feature 029)
  costBudgetEur: 0, // budget mensuel en euros, 0 = aucun (feature 040)
  ragStrict: false, // répondre uniquement à partir des documents (feature 036)
  sendLog: false, // journal local des envois, sans contenu (feature 037)
  energySuggest: true, // suggérer un modèle plus léger pour une question simple (feature 029)
  redactMode: "ask", // données sensibles avant envoi : "ask" | "auto" | "off" (feature 014)
  redactExemptLocal: true,
  redactTerms: [], // termes personnels à masquer, un par entrée ; « /motif/ » = expression régulière (feature 022)
  redactToolResults: false, // masquer aussi les résultats d'outils et extraits documentaires (feature 022) // pas de contrôle pour les fournisseurs locaux (localhost, réseau privé)
  showEnergy: true,
  energyMethod: "ecologits", // "ecologits" ou "saef"
  energyPreferProvider: true, // chiffres du fournisseur quand il en donne (Albert / OpenGateLLM)
  co2Zone: "auto", // "auto" (selon le fournisseur) ou code de zone (FRA, SWE, EU, USA, WOR…)
  // Titre affiché par l'application (barre latérale, popup, onglet, bouton de la barre d'outils, paramètres)
  appTitle: "AI Chat",
  emailLastTo: "", // derniers destinataires utilisés pour « Envoyer par e-mail »
  // Ouverture du bouton de la barre d'outils : "sidebar" ou "popup"
  openMode: "sidebar",
};

async function getKey(key, fallback) {
  const r = await area.get(key);
  return r[key] === undefined ? fallback : r[key];
}

// ---- Secrets chiffrés (voir lib/vault.js) -----------------------------------------------------------
// Champs secrets : `token` et valeurs d'en-têtes des fournisseurs, serveurs MCP et RAG distants ; `webSearchToken`.
// Ils sont chiffrés à l'écriture et déchiffrés à la lecture : le reste du code ne manipule que du texte clair.

const LISTS = ["providers", "mcpServers", "remoteRag"];
const vaultMeta = async () => (await getKey("vault", null)) ?? { mode: "local" };

export const getVaultMeta = vaultMeta;

async function decryptValue(key, v, state) {
  if (!vault.isEncrypted(v)) {
    if (v) state.plain = true; // ancienne valeur en clair : à migrer
    return v ?? "";
  }
  if (!key) return "";
  try {
    return await vault.decryptWith(key, v);
  } catch {
    state.broken = true;
    return "";
  }
}

async function encryptValue(key, v, old) {
  if (!v) return vault.isEncrypted(old) && !key ? old : ""; // verrouillé : on ne détruit pas une clé enregistrée
  if (vault.isEncrypted(v)) return v;
  if (!key) throw new vault.VaultLockedError();
  return vault.encryptWith(key, v);
}

const OAUTH_SECRETS = ["accessToken", "refreshToken", "clientSecret"]; // feature 028 : chiffrés comme les clés d'API

async function mapItemSecrets(item, fn, oldItem) {
  const out = { ...item, token: await fn(item.token, oldItem?.token) };
  if (item.oauth && typeof item.oauth === "object") {
    out.oauth = { ...item.oauth };
    for (const k of OAUTH_SECRETS) out.oauth[k] = await fn(item.oauth[k], oldItem?.oauth?.[k]);
  }
  if (item.headers && typeof item.headers === "object") {
    out.headers = {};
    for (const [h, v] of Object.entries(item.headers)) out.headers[h] = await fn(v, oldItem?.headers?.[h]);
  }
  return out;
}

/** Configuration déchiffrée ; `policy: false` : sans la stratégie de l'organisation (exports, sauvegardes). */
export async function loadConfig({ policy = true } = {}) {
  const r = await area.get([...LISTS, "settings", "vault"]);
  const meta = r.vault ?? { mode: "local" };
  const key = await vault.keyFor(meta);
  const state = { plain: false, broken: false };
  const dec = (v) => decryptValue(key, v, state);
  const out = {};
  for (const l of LISTS) out[l] = await Promise.all((r[l] ?? []).map((it) => mapItemSecrets(it, dec)));
  const settings = { ...DEFAULT_SETTINGS, ...(r.settings ?? {}) };
  settings.webSearchToken = await dec(settings.webSearchToken);
  settings.redactTerms = await openTerms(key, settings.redactTerms, state);
  // Stratégie de l'organisation (feature 035) : appliquée à la lecture, jamais enregistrée
  const cfg = {
    ...out,
    settings,
    vaultMode: meta.mode,
    vaultLocked: meta.mode === "password" && !key,
    vaultNeedsMigration: state.plain,
    vaultBroken: state.broken,
  };
  return policy ? applyPolicy(cfg, normalizePolicy(await readPolicy(api))) : cfg;
}

// Termes personnels à masquer (feature 031) : liste chiffrée en un bloc (JSON).
async function openTerms(key, v, state = {}) {
  if (Array.isArray(v)) {
    if (v.length) state.plain = true;
    return v;
  }
  if (!vault.isEncrypted(v)) return [];
  if (!key) return [];
  try {
    const list = JSON.parse(await vault.decryptWith(key, v));
    return Array.isArray(list) ? list : [];
  } catch {
    state.broken = true;
    return [];
  }
}
async function sealTerms(key, list) {
  if (!Array.isArray(list) || !list.length) return [];
  if (!key) throw new vault.VaultLockedError();
  return vault.encryptWith(key, JSON.stringify(list));
}

async function saveList(name, list) {
  list = list.map(({ blocked, managed, ...it }) => it); // marques de la stratégie (feature 035) non enregistrées
  const meta = await vaultMeta();
  const key = await vault.keyFor(meta);
  const old = new Map(((await getKey(name, [])) ?? []).map((x) => [x.id, x]));
  const enc = await Promise.all(list.map((it) => mapItemSecrets(it, (v, o) => encryptValue(key, v, o), old.get(it.id))));
  await area.set({ [name]: enc });
}

export const saveProviders = (list) => saveList("providers", list);
export const saveMcpServers = (list) => saveList("mcpServers", list);
export const saveRemoteRag = (list) => saveList("remoteRag", list);

export async function saveSettings(patch) {
  const cur = await getKey("settings", {});
  const next = { ...DEFAULT_SETTINGS, ...cur, ...patch };
  delete next._policy; // stratégie de l'organisation : jamais enregistrée (feature 035)
  const meta = await vaultMeta();
  const key = await vault.keyFor(meta);
  let plainTerms;
  if ("redactTerms" in patch && Array.isArray(patch.redactTerms)) {
    plainTerms = patch.redactTerms;
    next.redactTerms = await sealTerms(key, plainTerms);
  } else plainTerms = await openTerms(key, next.redactTerms);
  let plainToken;
  if ("webSearchToken" in patch && !vault.isEncrypted(patch.webSearchToken)) {
    plainToken = patch.webSearchToken ?? "";
    next.webSearchToken = await encryptValue(key, plainToken, cur.webSearchToken);
  } else {
    plainToken = await decryptValue(key, next.webSearchToken, {});
  }
  await area.set({ settings: next });
  // Réglages renvoyés tels que vus par l'application : stratégie de l'organisation appliquée (feature 035)
  const { rules } = normalizePolicy(await readPolicy(api));
  return clampSettings({ ...next, webSearchToken: plainToken, redactTerms: plainTerms, _policy: rules }, rules);
}

/** Ré-enregistre les secrets encore en clair (versions antérieures) sous forme chiffrée. */
export async function migrateSecrets() {
  const cfg = await loadConfig({ policy: false });
  if (cfg.vaultLocked) return false;
  const key = await vault.keyFor(await vaultMeta());
  if (cfg.vaultNeedsMigration) {
    await rekey(await vaultMeta(), key, cfg, key);
    await area.set({ atRestVersion: 1 });
    return true;
  }
  // Données au repos d'une version antérieure (feature 031) : chiffrées une fois
  if ((await getKey("atRestVersion", 0)) < 1) {
    const { records, index } = await resealConversations(key, key);
    await (await import("./ragdb.js")).reencryptAll(key, key);
    await area.set({ ...records, convIndex: index, atRestVersion: 1 });
    return true;
  }
  return false;
}

/**
 * Ré-chiffre tous les secrets et les données au repos (conversations, termes à masquer, base documentaire) avec une
 * nouvelle clé, puis enregistre les nouvelles métadonnées. `oldKey` : clé actuelle (null si perdue : les données
 * chiffrées illisibles sont alors supprimées). La base documentaire est ré-chiffrée d'abord (en une transaction) ;
 * le stockage local est écrit ensuite en une seule fois.
 */
async function rekey(meta, key, cfg, oldKey) {
  const enc = (v) => (v ? vault.encryptWith(key, v) : "");
  const data = { vault: meta };
  for (const l of LISTS) data[l] = await Promise.all(cfg[l].map((it) => mapItemSecrets(it, enc)));
  const rawSettings = (await getKey("settings", {})) ?? {};
  data.settings = { ...DEFAULT_SETTINGS, ...rawSettings, webSearchToken: await enc(cfg.settings.webSearchToken), redactTerms: await sealTerms(key, cfg.settings.redactTerms) };
  const { records, index, dropped } = await resealConversations(oldKey, key);
  Object.assign(data, records, { convIndex: index });
  // Journal des envois (feature 037) : re-chiffré, ou supprimé s'il est illisible (clé perdue)
  let log = [];
  try {
    log = await readSendLog(oldKey);
  } catch {
    log = [];
  }
  if (log.length) data.sendLog = await vault.encryptWith(key, JSON.stringify(log));
  else await area.remove("sendLog");
  const ragdb = await import("./ragdb.js");
  await ragdb.reencryptAll(oldKey, key);
  await area.set(data);
  if (dropped.length) await area.remove(dropped.map(convKey));
}

/** Active ou change le mot de passe principal (le coffre doit être déverrouillé). */
export async function setMasterPassword(password) {
  const cfg = await loadConfig({ policy: false });
  if (cfg.vaultLocked) throw new vault.VaultLockedError();
  const oldKey = await vault.keyFor(await vaultMeta());
  const { meta, key, raw } = await vault.createPasswordVault(password);
  await rekey(meta, key, cfg, oldKey);
  await vault.rememberSessionKey(raw);
}

/** Supprime le mot de passe principal : retour à la clé locale du navigateur. */
export async function removeMasterPassword() {
  const cfg = await loadConfig({ policy: false });
  if (cfg.vaultLocked) throw new vault.VaultLockedError();
  await rekey({ mode: "local" }, await vault.localKey(), cfg, await vault.keyFor(await vaultMeta()));
  await vault.lock();
}

/**
 * Mot de passe oublié : efface toutes les clés API et revient au mode local. Les conversations, termes à masquer et
 * documents chiffrés avec le mot de passe sont illisibles : ils sont supprimés (feature 031).
 */
export async function resetVault() {
  const cfg = await loadConfig({ policy: false });
  for (const l of LISTS) cfg[l] = cfg[l].map((it) => ({ ...it, token: "", headers: Object.fromEntries(Object.keys(it.headers ?? {}).map((h) => [h, ""])) }));
  cfg.settings.webSearchToken = "";
  await rekey({ mode: "local" }, await vault.localKey(), cfg, await vault.keyFor(await vaultMeta()));
  await vault.lock();
}

export async function unlockVault(password) {
  return vault.unlock(password, await vaultMeta());
}

export const lockVault = () => vault.lock();

/** Appelle cb() quand la configuration change (autre page, onglet d'options…). */
export function onConfigChanged(cb) {
  if (!api?.storage?.onChanged) return () => {};
  const fn = (changes, areaName) => {
    if (areaName === "session" && "vaultKey" in changes) return cb(changes); // déverrouillage / verrouillage
    if (areaName !== "local") return;
    if (["providers", "mcpServers", "remoteRag", "settings", "vault"].some((k) => k in changes)) cb(changes);
  };
  api.storage.onChanged.addListener(fn);
  return () => api.storage.onChanged.removeListener(fn);
}

export function newProvider(partial = {}) {
  return {
    id: uid("p_"),
    name: "",
    type: "openai", // "openai" (compatible) | "anthropic"
    baseUrl: "",
    token: "",
    headers: {},
    models: [],
    defaultModel: "",
    enabled: true,
    ...partial,
  };
}

export function newMcpServer(partial = {}) {
  return {
    id: uid("m_"),
    name: "",
    url: "",
    token: "",
    headers: {},
    transport: "auto", // "auto" | "streamable" | "sse"
    enabled: true,
    oauth: null, // connexion OAuth (feature 028) : points d'accès, identifiant client, jetons (chiffrés)
    ...partial,
  };
}

export function newRemoteRag(partial = {}) {
  return {
    id: uid("r_"),
    name: "",
    description: "Recherche dans une base documentaire externe.",
    url: "",
    token: "",
    headers: {},
    bodyTemplate: '{"query": "{{query}}", "top_k": {{top_k}}}',
    resultPath: "",
    enabled: true,
    ...partial,
  };
}

// ---- Conversations -------------------------------------------------------

// Chiffrement au repos (feature 031) : le contenu d'une conversation est enregistré sous forme d'une chaîne chiffrée
// (JSON), le titre de l'index aussi. Les dates restent en clair (tri, durée de conservation).
const convKey = (id) => `conv:${id}`;
const currentKey = async () => vault.keyFor(await vaultMeta());
export const LOCKED_TITLE = "🔒 verrouillé";

async function sealConv(key, conv) {
  if (!key) throw new vault.VaultLockedError();
  return vault.encryptWith(key, JSON.stringify(conv));
}
/** Conversation en clair ; null si illisible ; VaultLockedError si la clé n'est pas disponible. */
async function openConv(key, v) {
  if (v == null) return null;
  if (!vault.isEncrypted(v)) return typeof v === "object" ? v : null; // version antérieure, en clair
  if (!key) throw new vault.VaultLockedError();
  try {
    return JSON.parse(await vault.decryptWith(key, v));
  } catch {
    return null;
  }
}
async function openTitle(key, t) {
  if (!vault.isEncrypted(t)) return { title: t ?? "" };
  if (!key) return { title: LOCKED_TITLE, locked: true };
  try {
    return { title: await vault.decryptWith(key, t) };
  } catch {
    return { title: "(illisible)", broken: true };
  }
}

/** Ré-chiffre toutes les conversations (et les titres de l'index) de `oldKey` vers `key` ; les illisibles sont écartées. */
async function resealConversations(oldKey, key) {
  const idx = await getKey("convIndex", []);
  const raw = idx.length ? await area.get(idx.map((e) => convKey(e.id))) : {};
  const records = {};
  const index = [];
  const dropped = [];
  for (const e of idx) {
    let conv = null;
    try {
      conv = await openConv(oldKey, raw[convKey(e.id)]);
    } catch {
      conv = null; // clé perdue
    }
    if (!conv) {
      dropped.push(e.id);
      continue;
    }
    records[convKey(e.id)] = await sealConv(key, conv);
    index.push({ ...e, title: await vault.encryptWith(key, conv.title ?? "") });
  }
  return { records, index, dropped };
}

/** Index des conversations (titres déchiffrés ; « 🔒 verrouillé » et `locked: true` sans la clé). */
export async function listConversations() {
  const idx = await getKey("convIndex", []);
  const key = await currentKey();
  const out = await Promise.all(idx.map(async (e) => ({ ...e, ...(await openTitle(key, e.title)) })));
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Conversation déchiffrée, null si absente ou illisible. Lève VaultLockedError si le coffre est verrouillé. */
export async function loadConversation(id) {
  return openConv(await currentKey(), await getKey(convKey(id), null));
}

async function writeConversation(conv, updatedAt) {
  const key = await currentKey();
  const sealed = await sealConv(key, conv);
  const idx = await getKey("convIndex", []);
  const entry = { id: conv.id, title: await vault.encryptWith(key, conv.title ?? ""), updatedAt };
  const i = idx.findIndex((e) => e.id === conv.id);
  if (i === -1) idx.push(entry);
  else idx[i] = entry;
  await area.set({ [convKey(conv.id)]: sealed, convIndex: idx });
}

export function newConversation(partial = {}) {
  const now = Date.now();
  return { id: uid("c_"), title: "Nouvelle conversation", createdAt: now, updatedAt: now, messages: [], ...partial };
}

export async function saveConversation(conv) {
  conv.updatedAt = Date.now();
  await writeConversation(conv, conv.updatedAt);
}

/** Écrit une conversation telle quelle (restauration : date de mise à jour conservée). */
export async function importConversation(conv) {
  if (!conv?.id || !Array.isArray(conv.messages)) return;
  await writeConversation(conv, conv.updatedAt ?? Date.now());
}

export async function deleteConversation(id) {
  await area.remove(convKey(id));
  const idx = await getKey("convIndex", []);
  await area.set({ convIndex: idx.filter((e) => e.id !== id) });
}

export async function deleteAllConversations() {
  const idx = await getKey("convIndex", []);
  await area.remove(idx.map((e) => convKey(e.id)));
  await area.set({ convIndex: [] });
}

// ---- Durée de conservation (feature 030) ----

const expired = (idx, days, now) => (days > 0 ? idx.filter((e) => (e.updatedAt ?? 0) < now - days * 86400000) : []);

export async function countExpiredConversations(days, { now = Date.now() } = {}) {
  return expired(await getKey("convIndex", []), days, now).length;
}

/** Supprime les conversations non modifiées depuis `days` jours (sauf `keepId`, la conversation ouverte). */
export async function purgeOldConversations(days, { now = Date.now(), keepId = null } = {}) {
  const idx = await getKey("convIndex", []);
  const old = expired(idx, days, now).filter((e) => e.id !== keepId);
  if (!old.length) return 0;
  const ids = new Set(old.map((e) => e.id));
  await area.remove(old.map((e) => convKey(e.id)));
  await area.set({ convIndex: idx.filter((e) => !ids.has(e.id)) });
  if (ids.has(await getKey("lastConversationId", null))) await area.set({ lastConversationId: null });
  return old.length;
}

export async function getLastConversationId() {
  return getKey("lastConversationId", null);
}
export const setLastConversationId = (id) => area.set({ lastConversationId: id });

// ---- Bilan énergie cumulé (feature 020) ------------------------------------------------------------------

export const loadEnergyLog = () => getKey("energyLog", { version: 1, days: {} });
export const saveEnergyLog = (log) => area.set({ energyLog: log });
let energyChain = Promise.resolve();
/**
 * Ajoute le bilan d'une réponse au journal (écritures en file pour ne rien perdre) et renvoie les seuils du budget
 * mensuel franchis pour la première fois ce mois-ci (feature 029) : { alerts, monthWh }.
 */
export const recordEnergy = (report, now = new Date(), budgetWh = 0, budgetEur = 0) => {
  const run = energyChain.then(async () => {
    const e = newBudgetAlerts(addToLog(await loadEnergyLog(), report, now), budgetWh, now);
    const c = newCostAlerts(e.log, budgetEur, now); // budget en euros (feature 040)
    await saveEnergyLog(c.log);
    return { alerts: e.alerts, monthWh: monthWh(c.log, now), costAlerts: c.alerts, monthEur: monthEur(c.log, now) };
  });
  energyChain = run.catch(() => {});
  return run.catch(() => ({ alerts: [], monthWh: 0, costAlerts: [], monthEur: 0 }));
};

// ---- Journal local des envois (feature 037) ------------------------------------------------------------------
// Liste chiffrée en un bloc (clé du coffre). Coffre verrouillé : entrées gardées en mémoire, écrites plus tard.

let sendLogChain = Promise.resolve();
const sendLogPending = [];

async function readSendLog(key) {
  const raw = await getKey("sendLog", null);
  if (!raw) return [];
  if (!vault.isEncrypted(raw)) return Array.isArray(raw) ? raw : [];
  if (!key) throw new vault.VaultLockedError();
  try {
    const list = JSON.parse(await vault.decryptWith(key, raw));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** Ajoute une entrée (métadonnées seulement) ; renvoie true si elle est écrite, false si gardée en attente. */
export function appendSendLog(entry, { retentionDays = 0, now = Date.now() } = {}) {
  sendLogPending.push(makeEntry(entry));
  const run = sendLogChain.then(async () => {
    const key = await currentKey();
    if (!key) return false;
    const list = pruneLog([...(await readSendLog(key)), ...sendLogPending.splice(0)], { retentionDays, now });
    await area.set({ sendLog: await vault.encryptWith(key, JSON.stringify(list)) });
    return true;
  });
  sendLogChain = run.catch(() => {});
  return run.catch(() => false);
}

/** Entrées déchiffrées, plus récentes d'abord (VaultLockedError si le coffre est verrouillé). */
export async function loadSendLog({ retentionDays = 0, now = Date.now() } = {}) {
  await sendLogChain;
  return pruneLog([...(await readSendLog(await currentKey())), ...sendLogPending], { retentionDays, now });
}

export async function clearSendLog() {
  await sendLogChain;
  sendLogPending.length = 0;
  await area.remove("sendLog");
}
