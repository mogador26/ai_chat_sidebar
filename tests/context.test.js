// Feature 017 : longues conversations (estimation, limite de contexte, résumé des anciens échanges).
import test from "node:test";
import assert from "node:assert/strict";
import { estimateTokens, conversationTokens, contextWindow, planCompaction, buildView, summaryRequest, formatTokens } from "../lib/context.js";

const u = (t) => ({ role: "user", content: t });
const a = (t) => ({ role: "assistant", content: t });

test("estimation et limites connues (réglage prioritaire, défaut 32 000)", () => {
  assert.equal(estimateTokens("x".repeat(350)), 100);
  assert.equal(conversationTokens([u("x".repeat(35)), a("y".repeat(35))]), 10 + 4 + 10 + 4);
  assert.equal(contextWindow("claude-sonnet-4-5", {}), 200000);
  assert.equal(contextWindow("gpt-4o-mini", {}), 128000);
  assert.equal(contextWindow("mistral-large-latest", {}), 128000);
  assert.equal(contextWindow("modele-inconnu", {}), 32000);
  assert.equal(contextWindow("gpt-4o", { contextWindow: 8000 }), 8000);
  assert.equal(formatTokens(12345), "12 k");
  assert.equal(formatTokens(950), "950");
});

test("plan : rien sous le seuil ; au-delà, coupure sur une question, derniers échanges gardés, appels d'outils jamais séparés", () => {
  const big = "x".repeat(3500); // 1 000 tokens
  const msgs = [u(big), a(big), u(big), { role: "assistant", content: "", toolCalls: [{ id: "t", name: "f", arguments: {} }] }, { role: "tool", toolCallId: "t", content: big }, a(big), u(big), a(big), u("dernière question")];
  assert.equal(planCompaction(msgs, { window: 100000 }), null);
  const p = planCompaction(msgs, { window: 6000 });
  assert.ok(p);
  assert.equal(msgs[p.cut].role, "user");
  assert.ok(p.cut > 0 && p.cut < msgs.length);
  assert.ok(conversationTokens(msgs.slice(p.cut)) <= 6000 * 0.5, "la partie gardée tient dans la moitié de la fenêtre");
  assert.equal(p.tooBig, false);
  // Un dernier message énorme : signalé
  const huge = [u("a"), a("b"), u("x".repeat(35000 * 3.5))];
  const q = planCompaction(huge, { window: 32000 });
  assert.equal(q.cut, 2);
  assert.equal(q.tooBig, true);
});

test("vue envoyée au modèle : résumé puis messages récents ; requête de résumé bornée", () => {
  const msgs = [u("Q1"), a("R1"), u("Q2"), a("R2"), u("Q3")];
  assert.equal(buildView(msgs, null), msgs);
  const v = buildView(msgs, { text: "Résumé : Q1/R1.", upTo: 2 });
  assert.equal(v.length, 5);
  assert.match(v[0].content, /^\[Résumé des échanges précédents/);
  assert.match(v[0].content, /Résumé : Q1\/R1\./);
  assert.equal(v[1].role, "assistant");
  assert.deepEqual(v.slice(2), msgs.slice(2));
  const req = summaryRequest(msgs, 0, 4, { text: "Ancien résumé." }, { window: 32000 });
  assert.match(req.system, /résume/i);
  assert.match(req.messages[0].content, /Ancien résumé\.[\s\S]*Utilisateur : Q1[\s\S]*Assistant : R2/);
  const long = summaryRequest([u("x".repeat(500000)), a("y")], 0, 2, null, { window: 32000 });
  assert.ok(long.messages[0].content.length < 32000 * 3.5 * 0.7, "transcription tronquée pour tenir dans la fenêtre");
});
