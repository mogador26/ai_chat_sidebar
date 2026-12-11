// Feature 019 : sauvegarde chiffrée (format, chiffrement authentifié, erreurs claires).
import test from "node:test";
import assert from "node:assert/strict";
import { encryptBackup, decryptBackup, describeBackup, BackupError, MAGIC } from "../lib/backup.js";

const payload = {
  format: "ai-chat-sidebar-backup",
  version: 1,
  createdAt: "2026-12-11T09:00:00.000Z",
  contents: { config: { providers: [{ id: "p1", name: "Mock", token: "sk-secret-123" }], mcpServers: [], remoteRag: [], settings: {} }, conversations: [{ id: "c1", messages: [] }], rag: [{ collection: { id: "col1", name: "Docs" }, documents: [{}, {}], chunks: [] }], energyLog: { days: { "2026-12-11": {} } } },
};

test("aller-retour : contenu compressé puis chiffré (rien de lisible), restitué à l'identique", async () => {
  const bytes = await encryptBackup(payload, "une phrase de passe solide");
  assert.ok(bytes instanceof Uint8Array);
  const head = new TextDecoder().decode(bytes.slice(0, 200));
  assert.ok(head.startsWith(MAGIC + "\n"));
  assert.match(head, /"kdf":"PBKDF2-SHA256","iterations":600000/);
  const all = new TextDecoder("latin1").decode(bytes);
  assert.ok(!all.includes("sk-secret-123") && !all.includes("Mock"), "aucune donnée en clair");
  assert.deepEqual(await decryptBackup(bytes, "une phrase de passe solide"), payload);
  assert.deepEqual(describeBackup(payload), { createdAt: "2026-12-11T09:00:00.000Z", providers: 1, mcpServers: 0, remoteRag: 0, conversations: 1, collections: 1, documents: 2, energyDays: 1, prompts: false });
});

test("erreurs : phrase de passe trop courte, mauvaise phrase, fichier altéré, autre fichier, version inconnue", async () => {
  await assert.rejects(encryptBackup(payload, "court"), /12 caractères/);
  const bytes = await encryptBackup(payload, "une phrase de passe solide");
  await assert.rejects(decryptBackup(bytes, "mauvaise phrase de passe"), (e) => e instanceof BackupError && /phrase de passe incorrecte ou fichier altéré/.test(e.message));
  const t = bytes.slice();
  t[t.length - 5] ^= 1;
  await assert.rejects(decryptBackup(t, "une phrase de passe solide"), /altéré/);
  // En-tête modifié (authentifié) : refusé aussi
  const h = bytes.slice();
  const i = new TextDecoder().decode(h).indexOf('"created"');
  h[i + 12] = h[i + 12] === 0x31 ? 0x32 : 0x31;
  await assert.rejects(decryptBackup(h, "une phrase de passe solide"), /altéré/);
  await assert.rejects(decryptBackup(new TextEncoder().encode('{"format":"x"}'), "une phrase de passe solide"), /pas une sauvegarde/);
  const v2 = new TextEncoder().encode(new TextDecoder().decode(bytes.slice(0, 120)).replace(MAGIC, "AICHATBK9"));
  await assert.rejects(decryptBackup(v2, "x".repeat(12)), /version/);
});
