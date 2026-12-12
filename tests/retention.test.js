// Feature 030 : durée de conservation des conversations.
import test from "node:test";
import assert from "node:assert/strict";
import * as store from "../lib/storage.js";

const DAY = 86400000;

test("conservation : conversations plus anciennes supprimées, conversation ouverte épargnée, 0 = illimitée", async () => {
  await store.deleteAllConversations();
  const now = Date.now();
  for (const [id, age] of [["c_recent", 2], ["c_vieux", 40], ["c_ouvert", 100], ["c_tres_vieux", 400]])
    await store.importConversation({ id, title: id, createdAt: now - age * DAY, updatedAt: now - age * DAY, messages: [{ role: "user", content: "x" }] });
  assert.deepEqual(await store.countExpiredConversations(30, { now }), 3);
  assert.equal(await store.purgeOldConversations(0, { now }), 0, "illimitée");
  const n = await store.purgeOldConversations(30, { now, keepId: "c_ouvert" });
  assert.equal(n, 2);
  assert.deepEqual((await store.listConversations()).map((c) => c.id).sort(), ["c_ouvert", "c_recent"]);
  assert.equal(await store.loadConversation("c_vieux"), null);
});
