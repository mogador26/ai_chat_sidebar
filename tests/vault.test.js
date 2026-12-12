// Chiffrement des clés API : jamais en clair dans le stockage, mot de passe principal, verrouillage, migration.
import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";

// Stockage simulé partagé, inspectable (contenu brut tel qu'écrit sur disque)
const raw = new Map();
const session = new Map();
const listeners = new Set();
const fire = (changes, area) => listeners.forEach((f) => f(changes, area));
const mkArea = (m, name) => ({
  async get(keys) {
    const list = keys == null ? [...m.keys()] : [].concat(keys);
    return Object.fromEntries(list.filter((k) => m.has(k)).map((k) => [k, structuredClone(m.get(k))]));
  },
  async set(o) {
    for (const [k, v] of Object.entries(o)) m.set(k, structuredClone(v));
    fire(Object.fromEntries(Object.keys(o).map((k) => [k, {}])), name);
  },
  async remove(k) {
    for (const x of [].concat(k)) m.delete(x);
    fire({ [k]: {} }, name);
  },
});
globalThis.browser = {
  storage: { local: mkArea(raw, "local"), session: mkArea(session, "session"), onChanged: { addListener: (f) => listeners.add(f), removeListener: (f) => listeners.delete(f) } },
};
const store = await import("../lib/storage.js");
const vault = await import("../lib/vault.js");
const dump = () => JSON.stringify(Object.fromEntries(raw));

test("clé locale : tokens, en-têtes et clé de recherche chiffrés au repos, relus en clair", async () => {
  await store.saveProviders([store.newProvider({ id: "p1", baseUrl: "https://api.openai.com/v1", token: "sk-PROV-123456", headers: { "X-Org": "org-SECRET" } })]);
  await store.saveMcpServers([store.newMcpServer({ id: "m1", url: "https://mcp.exemple.fr/mcp", token: "MCP-SECRET-1" })]);
  await store.saveRemoteRag([store.newRemoteRag({ id: "r1", url: "https://rag.exemple.fr/q", token: "RAG-SECRET-1" })]);
  const ret = await store.saveSettings({ webSearchToken: "BRAVE-SECRET-1", webEngine: "brave" });
  assert.equal(ret.webSearchToken, "BRAVE-SECRET-1");
  for (const secret of ["sk-PROV-123456", "org-SECRET", "MCP-SECRET-1", "RAG-SECRET-1", "BRAVE-SECRET-1"]) assert.ok(!dump().includes(secret), secret);
  assert.ok(raw.get("providers")[0].token.startsWith("enc:v1:"));
  const cfg = await store.loadConfig();
  assert.equal(cfg.providers[0].token, "sk-PROV-123456");
  assert.equal(cfg.providers[0].headers["X-Org"], "org-SECRET");
  assert.equal(cfg.mcpServers[0].token, "MCP-SECRET-1");
  assert.equal(cfg.remoteRag[0].token, "RAG-SECRET-1");
  assert.equal(cfg.settings.webSearchToken, "BRAVE-SECRET-1");
  assert.equal(cfg.vaultMode, "local");
  assert.equal(cfg.vaultLocked, false);
  // un réglage modifié sans toucher au token le conserve
  await store.saveSettings({ webMaxResults: 3 });
  assert.equal((await store.loadConfig()).settings.webSearchToken, "BRAVE-SECRET-1");
  // deux chiffrements d'une même clé diffèrent (IV aléatoire)
  const k = await vault.localKey();
  assert.notEqual(await vault.encryptWith(k, "x"), await vault.encryptWith(k, "x"));
});

test("migration : une clé enregistrée en clair par une ancienne version est chiffrée", async () => {
  const list = raw.get("providers");
  raw.set("providers", [...list, { id: "old", name: "Ancien", type: "openai", baseUrl: "https://a.fr/v1", token: "sk-OLD-PLAINTEXT", headers: {} }]);
  const before = await store.loadConfig();
  assert.equal(before.vaultNeedsMigration, true);
  assert.equal(before.providers[1].token, "sk-OLD-PLAINTEXT");
  assert.equal(await store.migrateSecrets(), true);
  assert.ok(!dump().includes("sk-OLD-PLAINTEXT"));
  assert.equal((await store.loadConfig()).providers[1].token, "sk-OLD-PLAINTEXT");
  assert.equal(await store.migrateSecrets(), false);
});

test("mot de passe principal : chiffrement, verrouillage sans perte, déverrouillage, changement, suppression", { timeout: 60000 }, async () => {
  await assert.rejects(store.setMasterPassword("court"), /8 caractères/);
  await store.setMasterPassword("correct horse battery");
  let cfg = await store.loadConfig();
  assert.equal(cfg.vaultMode, "password");
  assert.equal(cfg.vaultLocked, false);
  assert.equal(cfg.providers[0].token, "sk-PROV-123456");
  assert.equal(raw.get("vault").iterations, 600000);
  assert.ok(!dump().includes("correct horse"));

  // verrouillé : clés illisibles, et un enregistrement sans token ne les efface pas
  await store.lockVault();
  cfg = await store.loadConfig();
  assert.equal(cfg.vaultLocked, true);
  assert.equal(cfg.providers[0].token, "");
  assert.equal(cfg.settings.webSearchToken, "");
  await store.saveProviders(cfg.providers.map((p) => ({ ...p, name: "Renommé" })));
  await store.saveSettings({ ...cfg.settings, webMaxResults: 4 });
  await assert.rejects(store.saveProviders([{ ...cfg.providers[0], token: "nouvelle" }]), vault.VaultLockedError);

  assert.equal(await store.unlockVault("mauvais mot de passe"), false);
  assert.equal(await store.unlockVault("correct horse battery"), true);
  cfg = await store.loadConfig();
  assert.equal(cfg.providers[0].name, "Renommé");
  assert.equal(cfg.providers[0].token, "sk-PROV-123456");
  assert.equal(cfg.settings.webSearchToken, "BRAVE-SECRET-1");

  // la clé de la clé locale ne permet plus de lire les secrets
  const local = await vault.localKey();
  await assert.rejects(vault.decryptWith(local, raw.get("providers")[0].token));

  await store.setMasterPassword("un autre mot de passe");
  await store.lockVault();
  assert.equal(await store.unlockVault("correct horse battery"), false);
  assert.equal(await store.unlockVault("un autre mot de passe"), true);

  await store.removeMasterPassword();
  cfg = await store.loadConfig();
  assert.equal(cfg.vaultMode, "local");
  assert.equal(cfg.providers[0].token, "sk-PROV-123456");
  assert.equal(cfg.mcpServers[0].token, "MCP-SECRET-1");
});

test("mot de passe oublié : réinitialisation, les clés sont effacées mais la configuration reste", { timeout: 60000 }, async () => {
  await store.setMasterPassword("mot-de-passe-1");
  await store.lockVault();
  await store.resetVault();
  const cfg = await store.loadConfig();
  assert.equal(cfg.vaultMode, "local");
  assert.equal(cfg.vaultLocked, false);
  assert.equal(cfg.providers[0].token, "");
  assert.equal(cfg.providers[0].baseUrl, "https://api.openai.com/v1");
  assert.equal(cfg.settings.webSearchToken, "");
});

test("masquage d'une clé pour l'affichage", () => {
  assert.equal(vault.maskSecret("sk-ant-api03-abcdef1234"), "sk-a…1234");
  assert.equal(vault.maskSecret("court"), "•••••");
  assert.equal(vault.maskSecret(""), "");
});

test("OAuth MCP (feature 028) : jetons et secret client chiffrés au repos, relus en clair", async () => {
  await store.saveMcpServers([
    store.newMcpServer({ id: "mo", url: "https://mcp.exemple.fr/mcp", oauth: { issuer: "https://auth.exemple.fr", tokenEndpoint: "https://auth.exemple.fr/token", clientId: "client-1", clientSecret: "CS-SECRET", accessToken: "AT-SECRET", refreshToken: "RT-SECRET", expiresAt: 123 } }),
  ]);
  for (const secret of ["CS-SECRET", "AT-SECRET", "RT-SECRET"]) assert.ok(!dump().includes(secret), secret);
  assert.equal(raw.get("mcpServers")[0].oauth.clientId, "client-1");
  const cfg = await store.loadConfig();
  assert.equal(cfg.mcpServers[0].oauth.accessToken, "AT-SECRET");
  assert.equal(cfg.mcpServers[0].oauth.refreshToken, "RT-SECRET");
});
