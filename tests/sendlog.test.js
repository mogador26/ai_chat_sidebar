// Feature 037 : journal local des envois (métadonnées, chiffré, durée de conservation, CSV).
import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";

const raw = new Map();
const session = new Map();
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
globalThis.browser = { storage: { local: mkArea(raw), session: mkArea(session), onChanged: { addListener() {}, removeListener() {} } } };
const store = await import("../lib/storage.js");
const { makeEntry, pruneLog, sendLogToCsv } = await import("../lib/sendlog.js");

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 26, 9);

test("entrée : seuls les champs prévus sont gardés (aucun contenu)", () => {
  const e = makeEntry({ at: NOW, provider: "Albert", host: "albert.api.etalab.gouv.fr", model: "m", tools: ["web_search", "web_search"], redacted: 2, question: "SECRET", content: "SECRET", outcome: "bizarre" });
  assert.ok(!JSON.stringify(e).includes("SECRET"));
  assert.deepEqual(e.tools, ["web_search"]);
  assert.equal(e.outcome, "ok");
  assert.deepEqual(Object.keys(e), ["at", "provider", "host", "model", "assistant", "local", "tokensIn", "redacted", "tools", "sources", "outcome", "wh", "eur"]);
});

test("conservation : durée choisie, sinon 400 jours ; plus récentes d'abord", () => {
  const list = [makeEntry({ at: NOW - 10 * DAY }), makeEntry({ at: NOW - 1 * DAY }), makeEntry({ at: NOW - 500 * DAY })];
  assert.deepEqual(pruneLog(list, { now: NOW }).map((e) => (NOW - e.at) / DAY), [1, 10]);
  assert.deepEqual(pruneLog(list, { retentionDays: 7, now: NOW }).map((e) => (NOW - e.at) / DAY), [1]);
});

test("stockage : chiffré, relu, effacé ; re-chiffré au changement de mot de passe ; en attente si verrouillé", async () => {
  await store.appendSendLog({ at: NOW, provider: "Fournisseur-ZZ", host: "api.zz.example", model: "m1", tools: ["rag_search"], sources: 2, eur: 0.001, wh: 0.3 }, { now: NOW });
  assert.ok(String(raw.get("sendLog")).startsWith("enc:v1:"));
  assert.ok(!JSON.stringify([...raw]).includes("Fournisseur-ZZ"));
  assert.equal((await store.loadSendLog({ now: NOW }))[0].provider, "Fournisseur-ZZ");

  await store.setMasterPassword("motdepasse-solide");
  assert.equal((await store.loadSendLog({ now: NOW })).length, 1, "re-chiffré avec le mot de passe");
  await store.lockVault();
  assert.equal(await store.appendSendLog({ at: NOW + 1, provider: "Pendant-verrou" }, { now: NOW }), false);
  await assert.rejects(store.loadSendLog({ now: NOW }));
  assert.ok(await store.unlockVault("motdepasse-solide"));
  assert.equal(await store.appendSendLog({ at: NOW + 2, provider: "Après" }, { now: NOW }), true);
  assert.deepEqual((await store.loadSendLog({ now: NOW })).map((e) => e.provider), ["Après", "Pendant-verrou", "Fournisseur-ZZ"]);

  const csv = sendLogToCsv(await store.loadSendLog({ now: NOW }));
  assert.ok(csv.startsWith("\ufeffdate;fournisseur;hôte;modèle;assistant;local;tokens envoyés (estimés);données masquées;outils;sources;résultat;Wh;€\r\n"));
  assert.match(csv, /;Fournisseur-ZZ;api\.zz\.example;m1;;non;;0;rag_search;2;réussi;0,3;0,001\r\n/);

  await store.clearSendLog();
  assert.equal(raw.has("sendLog"), false);
  assert.deepEqual(await store.loadSendLog({ now: NOW }), []);
  await store.removeMasterPassword();
});
