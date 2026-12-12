// Accès à browser.storage.local (avec repli mémoire pour les tests Node).
import { uid } from "./util.js";
import * as vault from "./vault.js";

import { DEFAULT_PROMPTS } from "./assistants.js";
import { addToLog, newBudgetAlerts, monthWh } from "./energylog.js";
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
  energyBudgetWh: 0, // budget énergie mensuel en Wh, 0 = aucun (feature 029)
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

export async function loadConfig() {
  const r = await area.get([...LISTS, "settings", "vault"]);
  const meta = r.vault ?? { mode: "local" };
  const key = await vault.keyFor(meta);
  const state = { plain: false, broken: false };
  const dec = (v) => decryptValue(key, v, state);
  const out = {};
  for (const l of LISTS) out[l] = await Promise.all((r[l] ?? []).map((it) => mapItemSecrets(it, dec)));
  const settings = { ...DEFAULT_SETTINGS, ...(r.settings ?? {}) };
  settings.webSearchToken = await dec(settings.webSearchToken);
  return {
    ...out,
    settings,
    vaultMode: meta.mode,
    vaultLocked: meta.mode === "password" && !key,
    vaultNeedsMigration: state.plain,
    vaultBroken: state.broken,
  };
}

async function saveList(name, list) {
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
  const meta = await vaultMeta();
  const key = await vault.keyFor(meta);
  let plainToken;
  if ("webSearchToken" in patch && !vault.isEncrypted(patch.webSearchToken)) {
    plainToken = patch.webSearchToken ?? "";
    next.webSearchToken = await encryptValue(key, plainToken, cur.webSearchToken);
  } else {
    plainToken = await decryptValue(key, next.webSearchToken, {});
  }
  await area.set({ settings: next });
  return { ...next, webSearchToken: plainToken };
}

/** Ré-enregistre les secrets encore en clair (versions antérieures) sous forme chiffrée. */
export async function migrateSecrets() {
  const cfg = await loadConfig();
  if (!cfg.vaultNeedsMigration || cfg.vaultLocked) return false;
  await rekey(await vaultMeta(), await vault.keyFor(await vaultMeta()), cfg);
  return true;
}

/** Ré-chiffre tous les secrets avec une nouvelle clé et enregistre les nouvelles métadonnées en une seule écriture. */
async function rekey(meta, key, cfg) {
  const enc = (v) => (v ? vault.encryptWith(key, v) : "");
  const data = { vault: meta };
  for (const l of LISTS) data[l] = await Promise.all(cfg[l].map((it) => mapItemSecrets(it, enc)));
  const rawSettings = (await getKey("settings", {})) ?? {};
  data.settings = { ...DEFAULT_SETTINGS, ...rawSettings, webSearchToken: await enc(cfg.settings.webSearchToken) };
  await area.set(data);
}

/** Active ou change le mot de passe principal (le coffre doit être déverrouillé). */
export async function setMasterPassword(password) {
  const cfg = await loadConfig();
  if (cfg.vaultLocked) throw new vault.VaultLockedError();
  const { meta, key, raw } = await vault.createPasswordVault(password);
  await vault.rememberSessionKey(raw);
  await rekey(meta, key, cfg);
}

/** Supprime le mot de passe principal : retour à la clé locale du navigateur. */
export async function removeMasterPassword() {
  const cfg = await loadConfig();
  if (cfg.vaultLocked) throw new vault.VaultLockedError();
  await rekey({ mode: "local" }, await vault.localKey(), cfg);
  await vault.lock();
}

/** Mot de passe oublié : efface toutes les clés API et revient au mode local. */
export async function resetVault() {
  const cfg = await loadConfig();
  for (const l of LISTS) cfg[l] = cfg[l].map((it) => ({ ...it, token: "", headers: Object.fromEntries(Object.keys(it.headers ?? {}).map((h) => [h, ""])) }));
  cfg.settings.webSearchToken = "";
  await rekey({ mode: "local" }, await vault.localKey(), cfg);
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

const convKey = (id) => `conv:${id}`;

export async function listConversations() {
  const idx = await getKey("convIndex", []);
  return [...idx].sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadConversation(id) {
  return getKey(convKey(id), null);
}

export function newConversation(partial = {}) {
  const now = Date.now();
  return { id: uid("c_"), title: "Nouvelle conversation", createdAt: now, updatedAt: now, messages: [], ...partial };
}

export async function saveConversation(conv) {
  conv.updatedAt = Date.now();
  await area.set({ [convKey(conv.id)]: conv });
  const idx = await getKey("convIndex", []);
  const entry = { id: conv.id, title: conv.title, updatedAt: conv.updatedAt };
  const i = idx.findIndex((e) => e.id === conv.id);
  if (i === -1) idx.push(entry);
  else idx[i] = entry;
  await area.set({ convIndex: idx });
}

/** Écrit une conversation telle quelle (restauration : date de mise à jour conservée). */
export async function importConversation(conv) {
  if (!conv?.id || !Array.isArray(conv.messages)) return;
  await area.set({ [convKey(conv.id)]: conv });
  const idx = await getKey("convIndex", []);
  const entry = { id: conv.id, title: conv.title, updatedAt: conv.updatedAt ?? Date.now() };
  const i = idx.findIndex((e) => e.id === conv.id);
  if (i === -1) idx.push(entry);
  else idx[i] = entry;
  await area.set({ convIndex: idx });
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
export const recordEnergy = (report, now = new Date(), budgetWh = 0) => {
  const run = energyChain.then(async () => {
    const { alerts, log } = newBudgetAlerts(addToLog(await loadEnergyLog(), report, now), budgetWh, now);
    await saveEnergyLog(log);
    return { alerts, monthWh: monthWh(log, now) };
  });
  energyChain = run.catch(() => {});
  return run.catch(() => ({ alerts: [], monthWh: 0 }));
};
