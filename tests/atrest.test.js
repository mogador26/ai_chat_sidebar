// Feature 031 : conversations, termes à masquer et base documentaire chiffrés au repos.
import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";

// Stockage simulé inspectable (contenu brut tel qu'écrit sur disque)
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
const ragdb = await import("../lib/ragdb.js");
const { VaultLockedError } = await import("../lib/vault.js");

const dumpLocal = () => JSON.stringify(Object.fromEntries(raw));
async function dumpIdb() {
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open("ai-chat-rag");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const all = async (s) => new Promise((res) => (db.transaction(s).objectStore(s).getAll().onsuccess = (e) => res(e.target.result)));
  const out = JSON.stringify({ d: await all("documents"), c: (await all("chunks")).map((c) => ({ ...c, vec: null })) });
  db.close();
  return out;
}
const SECRET_CONV = "Mon diagnostic médical confidentiel";
const SECRET_DOC = "Contrat secret Dupont-Durand";

test("clé locale : aucun texte de conversation, de titre, de terme ni d'extrait en clair ; relus en clair", async () => {
  const conv = store.newConversation({ title: `Titre ${SECRET_CONV}` });
  conv.messages.push({ role: "user", content: SECRET_CONV }, { role: "assistant", content: "Réponse." });
  await store.saveConversation(conv);
  await store.saveSettings({ redactTerms: ["Dupont", "/AB-\\d+/"] });
  const col = await ragdb.createCollection("Juridique");
  await ragdb.addDocument(col.id, { name: `${SECRET_DOC}.pdf`, text: `${SECRET_DOC} : clause de confidentialité. `.repeat(20), url: "https://intra.example/contrat-dupont" });

  for (const s of [SECRET_CONV, "Dupont", "AB-"]) assert.ok(!dumpLocal().includes(s), `stockage local : « ${s} » en clair`);
  const idb = await dumpIdb();
  for (const s of ["Dupont", "contrat-dupont", "clause"]) assert.ok(!idb.includes(s), `IndexedDB : « ${s} » en clair`);
  assert.ok(raw.get(`conv:${conv.id}`).startsWith("enc:v1:"));
  assert.ok(raw.get("convIndex")[0].title.startsWith("enc:v1:"));

  assert.equal((await store.loadConversation(conv.id)).messages[0].content, SECRET_CONV);
  assert.equal((await store.listConversations())[0].title, `Titre ${SECRET_CONV}`);
  assert.deepEqual((await store.loadConfig()).settings.redactTerms, ["Dupont", "/AB-\\d+/"]);
  assert.deepEqual((await store.saveSettings({ webMaxResults: 4 })).redactTerms, ["Dupont", "/AB-\\d+/"], "un autre réglage conserve les termes");
  const [doc] = await ragdb.listDocuments(col.id);
  assert.equal(doc.name, `${SECRET_DOC}.pdf`);
  assert.equal(doc.url, "https://intra.example/contrat-dupont");
  const { results } = await ragdb.search({ collectionIds: [col.id], query: "clause confidentialité" });
  assert.match(results[0].text, /clause/);
  assert.equal(results[0].docName, `${SECRET_DOC}.pdf`);
  const dump = await ragdb.exportCollection(col.id);
  assert.match(dump.chunks[0].text, /Dupont/, "export (sauvegarde) en clair, chiffré par la sauvegarde elle-même");
  await ragdb.importCollection(dump);
  assert.ok(!(await dumpIdb()).includes("Dupont"), "restauration rechiffrée");
});

test("migration : données d'une version antérieure chiffrées à la première ouverture", async () => {
  raw.set("conv:c_old", { id: "c_old", title: "Ancienne", createdAt: 1, updatedAt: 1, messages: [{ role: "user", content: "texte ANCIEN en clair" }] });
  raw.set("convIndex", [...raw.get("convIndex"), { id: "c_old", title: "Ancienne en clair", updatedAt: 1 }]);
  raw.set("settings", { ...raw.get("settings"), redactTerms: ["TermeAncien"] });
  raw.delete("atRestVersion");
  const col = (await ragdb.listCollections())[0];
  // Document écrit par une version antérieure (champs en clair)
  const db = await new Promise((res) => (indexedDB.open("ai-chat-rag").onsuccess = (e) => res(e.target.result)));
  await new Promise((res) => {
    const t = db.transaction(["documents", "chunks"], "readwrite");
    t.objectStore("documents").put({ id: "doc_old", collectionId: col.id, name: "vieux-PLAIN.txt", url: null, size: 10, chunkCount: 1, addedAt: 1 });
    t.objectStore("chunks").put({ id: "doc_old:0", collectionId: col.id, docId: "doc_old", docName: "vieux-PLAIN.txt", docUrl: null, idx: 0, text: "contenu PLAIN ancien", vec: null });
    t.oncomplete = res;
  });
  db.close();
  assert.ok(dumpLocal().includes("ANCIEN"));
  assert.equal(await store.migrateSecrets(), true);
  for (const s of ["ANCIEN", "Ancienne", "TermeAncien"]) assert.ok(!dumpLocal().includes(s), s);
  assert.ok(!(await dumpIdb()).includes("PLAIN"));
  assert.equal((await store.loadConversation("c_old")).messages[0].content, "texte ANCIEN en clair");
  assert.deepEqual((await store.loadConfig()).settings.redactTerms, ["TermeAncien"]);
  assert.equal(await store.migrateSecrets(), false, "une seule fois");
});

test("mot de passe principal : tout re-chiffré, verrouillé = illisible, déverrouillage, retrait ; mot de passe oublié", { timeout: 120000 }, async () => {
  const conv = (await store.listConversations()).find((c) => c.title.startsWith("Titre"));
  const before = raw.get(`conv:${conv.id}`);
  const col = (await ragdb.listCollections())[0];
  await store.setMasterPassword("motdepasse-solide");
  assert.notEqual(raw.get(`conv:${conv.id}`), before, "conversation re-chiffrée");
  assert.equal((await store.loadConversation(conv.id)).messages[0].content, SECRET_CONV, "lisible, déverrouillé");

  await store.lockVault();
  await assert.rejects(store.loadConversation(conv.id), VaultLockedError);
  const locked = await store.listConversations();
  assert.ok(locked.every((c) => c.locked && c.title === store.LOCKED_TITLE));
  await assert.rejects(ragdb.listDocuments(col.id), VaultLockedError);
  await assert.rejects(ragdb.search({ collectionIds: [col.id], query: "clause" }), VaultLockedError, "cache mémoire non servi verrouillé");
  await assert.rejects(store.saveConversation(store.newConversation()), VaultLockedError);
  assert.deepEqual((await store.loadConfig()).settings.redactTerms, []);
  assert.equal(await store.purgeOldConversations(1, { now: Date.now() + 10 * 86400000 }).then(() => true), true, "la purge fonctionne verrouillée (dates en clair)");
  // la purge a tout supprimé (dates anciennes) : on recrée pour la suite
  assert.ok(await store.unlockVault("motdepasse-solide"));
  const c2 = store.newConversation({ title: "Après" });
  c2.messages.push({ role: "user", content: "secret-après" });
  await store.saveConversation(c2);
  assert.match((await ragdb.search({ collectionIds: [col.id], query: "clause" })).results[0].text, /clause/);

  await store.removeMasterPassword();
  assert.equal((await store.loadConversation(c2.id)).messages[0].content, "secret-après", "retour à la clé locale");
  assert.ok((await ragdb.listDocuments(col.id)).length >= 1);

  // Mot de passe oublié : les données chiffrées avec l'ancien mot de passe sont supprimées, le reste continue
  await store.setMasterPassword("autre-mot-de-passe");
  await store.lockVault();
  await store.resetVault();
  assert.equal((await store.listConversations()).length, 0);
  assert.equal((await ragdb.listDocuments(col.id)).length, 0);
  assert.equal((await ragdb.getCollection(col.id)).docCount, 0);
  const c3 = store.newConversation({ title: "Neuve" });
  await store.saveConversation(c3);
  assert.equal((await store.listConversations())[0].title, "Neuve");
});
