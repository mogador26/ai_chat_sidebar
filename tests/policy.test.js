// Feature 035 : configuration imposée par l'organisation (storage.managed ← policies.json « 3rdparty »).
import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";

const raw = new Map();
const session = new Map();
let managed = {};
const mkArea = (m) => ({
  async get(keys) {
    const list = keys == null ? [...m.keys()] : [].concat(keys);
    return Object.fromEntries(list.filter((k) => m.has(k)).map((k) => [k, structuredClone(m.get(k))]));
  },
  async set(o) {
    for (const [k, v] of Object.entries(o)) m.set(k, structuredClone(v));
  },
  async remove(k) {
    for (const x of [].concat(k)) m.delete(x);
  },
});
globalThis.browser = {
  storage: { local: mkArea(raw), session: mkArea(session), managed: { get: async () => structuredClone(managed) }, onChanged: { addListener() {}, removeListener() {} } },
};
const store = await import("../lib/storage.js");
const { normalizePolicy, applyPolicy, providerBlock, clampSettings, describeRules } = await import("../lib/policy.js");
const { effectiveSettings } = await import("../lib/assistants.js");

test("normalisation : règles valides gardées, valeurs invalides signalées", () => {
  const { rules, errors, active } = normalizePolicy({
    allowedProviderUrls: ["https://albert.api.etalab.gouv.fr/", "ftp://x"],
    localOnly: "oui",
    maxRetentionDays: 90,
    redactMode: "off",
    allowedWebEngines: ["searxng", "google"],
    providers: [{ name: "Albert", baseUrl: "https://albert.api.etalab.gouv.fr/v1/", prices: [{ model: "*", in: 0, out: 0 }] }, { name: "" }],
    sendLog: true,
    message: "Charte IA : https://intranet.example/charte",
  });
  assert.ok(active);
  assert.deepEqual(rules.allowedProviderUrls, ["https://albert.api.etalab.gouv.fr/"]);
  assert.equal(rules.localOnly, undefined);
  assert.equal(rules.maxRetentionDays, 90);
  assert.equal(rules.redactMode, undefined);
  assert.deepEqual(rules.allowedWebEngines, ["searxng"]);
  assert.deepEqual(rules.providers, [{ id: "pol_albert", name: "Albert", type: "openai", baseUrl: "https://albert.api.etalab.gouv.fr/v1", models: null, prices: [{ model: "*", in: 0, out: 0 }] }]);
  assert.equal(errors.length, 5);
  assert.deepEqual(normalizePolicy({}), { rules: {}, errors: [], active: false });
  assert.ok(describeRules(rules).some((l) => /Conservation des conversations : 90 jours au plus/.test(l)));
});

test("application : fournisseurs autorisés / bloqués, confidentiel, réglages contraints même par un assistant", () => {
  const rules = { allowedProviderUrls: ["https://ok.example/"], maxRetentionDays: 30, redactMode: "ask", disableWebSearch: true, sendLog: true };
  assert.equal(providerBlock({ baseUrl: "https://ok.example/v1" }, rules), null);
  assert.match(providerBlock({ baseUrl: "https://autre.example/v1" }, rules), /non autorisée/);
  assert.match(providerBlock({ baseUrl: "https://ok.example/v1" }, { localOnly: true }), /distante/);
  assert.equal(providerBlock({ baseUrl: "http://localhost:11434/v1" }, { localOnly: true }), null);
  const s = clampSettings({ retentionDays: 0, redactMode: "off", webSearchEnabled: true, sendLog: false }, rules);
  assert.deepEqual([s.retentionDays, s.redactMode, s.webSearchEnabled, s.sendLog], [30, "ask", false, true]);
  assert.equal(clampSettings({ retentionDays: 7 }, rules).retentionDays, 7, "plus court que le maximum : conservé");
  const cfg = applyPolicy(
    { providers: [{ id: "p1", baseUrl: "https://autre.example/v1" }], mcpServers: [{ id: "m1", url: "https://mcp.example" }], remoteRag: [], settings: { webSearchEnabled: true, assistants: [{ id: "a", webSearch: "on" }], activeAssistantId: "a" } },
    { rules: { ...rules, disableMcp: true }, errors: [], active: true }
  );
  assert.match(cfg.providers[0].blocked, /non autorisée/);
  assert.match(cfg.mcpServers[0].blocked, /MCP désactivés/);
  assert.equal(effectiveSettings(cfg.settings).webSearchEnabled, false, "l'assistant ne peut pas réactiver la recherche web");
});

test("stockage : stratégie appliquée à la lecture, jamais enregistrée ni exportée ; fournisseur fourni + clé de l'utilisateur", async () => {
  managed = { providers: [{ id: "albert", name: "Albert", baseUrl: "https://albert.example/v1" }], allowedProviderUrls: ["https://albert.example/"], maxRetentionDays: 30 };
  await store.saveSettings({ retentionDays: 0 });
  await store.saveProviders([{ ...store.newProvider({ id: "p_perso", name: "Perso", baseUrl: "https://perso.example/v1", token: "sk-perso" }) }]);
  let cfg = await store.loadConfig();
  assert.equal(cfg.settings.retentionDays, 30);
  assert.ok(cfg.policy);
  const albert = cfg.providers.find((p) => p.id === "pol_albert");
  assert.equal(albert.managed, true);
  assert.match(cfg.providers.find((p) => p.id === "p_perso").blocked, /non autorisée/);
  // L'utilisateur saisit sa clé pour le fournisseur fourni ; l'adresse reste celle de la stratégie
  await store.saveProviders(cfg.providers.map((p) => (p.id === "pol_albert" ? { ...p, token: "sk-albert", baseUrl: "https://pirate.example" } : p)));
  const stored = JSON.stringify(raw.get("providers"));
  assert.ok(!/"managed"|"blocked"/.test(stored), "marques de la stratégie non enregistrées");
  cfg = await store.loadConfig();
  const a2 = cfg.providers.find((p) => p.id === "pol_albert");
  assert.equal(a2.token, "sk-albert");
  assert.equal(a2.baseUrl, "https://albert.example/v1");
  const settingsSaved = await store.saveSettings({ ...cfg.settings, appTitle: "Test" });
  assert.ok(!("_policy" in raw.get("settings")));
  assert.equal(raw.get("settings").retentionDays, 30, "valeur contrainte réécrite telle quelle par un enregistrement complet : sans effet hors stratégie");
  assert.ok(settingsSaved);
  assert.equal((await store.loadConfig({ policy: false })).providers.some((p) => p.managed), false);
  managed = {};
  cfg = await store.loadConfig();
  assert.equal(cfg.policy, null);
  assert.ok(!cfg.providers.find((p) => p.id === "p_perso").blocked);
});

test("enregistrement d'un réglage : la valeur renvoyée reste contrainte par la stratégie", async () => {
  managed = { disableWebSearch: true, sendLog: true };
  try {
    const s = await store.saveSettings({ webSearchEnabled: true, sendLog: false });
    assert.equal(s.webSearchEnabled, false);
    assert.equal(s.sendLog, true);
    assert.equal(raw.get("settings").webSearchEnabled, true, "choix de l'utilisateur conservé pour le jour où la stratégie est retirée");
    assert.ok(!("_policy" in raw.get("settings")));
  } finally {
    managed = {};
  }
});
