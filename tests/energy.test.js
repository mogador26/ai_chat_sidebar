// Indicateur énergie / CO2 : méthode EcoLogits, chiffres du fournisseur, analogies, lecture de l'usage dans les flux.
import test from "node:test";
import assert from "node:assert/strict";
import { saefClass, SAEF_CLASSES, modelSize, estimateWh, zoneForProvider, energyReport, analogies, formatWh, formatG, formatRange, sumReports, ZONES } from "../lib/energy.js";
import { chat, normalizeUsage } from "../lib/llm.js";
import { listen, readBody, sse } from "./helpers.js";

const close = (a, b, tol = 0.02) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-9), `${a} ≉ ${b}`);

test("taille des modèles déduite du nom", () => {
  assert.deepEqual(modelSize("llama-3.3-70b-instruct"), { total: 70, active: 70 });
  assert.deepEqual(modelSize("qwen2.5:7b"), { total: 7, active: 7 });
  assert.deepEqual(modelSize("Qwen/Qwen3-30B-A3B"), { total: 30, active: 3 });
  assert.deepEqual(modelSize("mixtral-8x7b-32768"), { total: 46.7, active: 12.9 });
  assert.deepEqual(modelSize("deepseek-r1"), { total: 671, active: 37 });
  assert.deepEqual(modelSize("gpt-oss-120b"), { total: 117, active: 5.1 });
  assert.deepEqual(modelSize("mistral-small-latest"), { total: 24, active: 24 });
  assert.deepEqual(modelSize("google/gemma-3-27b-it"), { total: 27, active: 27 });
  for (const id of ["gpt-4o", "claude-sonnet-4", "gemini-2.5-pro", "o3-mini", "BAAI/bge-m3", ""]) assert.equal(modelSize(id), null, id);
});

test("formule EcoLogits : ordres de grandeur pour 500 tokens", () => {
  // 8 Md : 1 GPU ; 70 Md : 168 Go -> 4 GPU (puissance de 2)
  close(estimateWh({ outputTokens: 500, total: 8, active: 8 }), 0.0445);
  close(estimateWh({ outputTokens: 500, total: 70, active: 70 }), 0.330);
  // la latence mesurée plafonne le temps de génération estimé (part « serveur »)
  assert.ok(estimateWh({ outputTokens: 500, total: 70, active: 70, latencySec: 5 }) < 0.330);
  assert.equal(estimateWh({ outputTokens: 0, total: 70, active: 70 }), 0);
});

test("zone électrique selon le fournisseur", () => {
  assert.equal(zoneForProvider({ baseUrl: "https://api.openai.com/v1" }), "USA");
  assert.equal(zoneForProvider({ baseUrl: "https://api.anthropic.com" }), "USA");
  assert.equal(zoneForProvider({ baseUrl: "https://api.mistral.ai/v1" }), "SWE");
  assert.equal(zoneForProvider({ baseUrl: "https://albert.api.etalab.gouv.fr/v1" }), "FRA");
  assert.equal(zoneForProvider({ baseUrl: "http://localhost:11434/v1" }), "FRA");
  assert.equal(zoneForProvider({ baseUrl: "https://llm.exemple.com/v1" }), "WOR");
});

test("bilan : estimation (taille connue / inconnue), tokens estimés, CO2 selon la zone ou le réglage", () => {
  const p = { name: "Mistral", baseUrl: "https://api.mistral.ai/v1" };
  const r = energyReport({ rounds: [{ usage: { outputTokens: 500 }, chars: 0, latencySec: 0 }], provider: p, model: "llama-3.3-70b" });
  assert.equal(r.source, "estimate");
  close(r.wh.mid, 0.330);
  close(r.g.mid, (0.330 * ZONES.SWE.g) / 1000);
  assert.equal(r.zone, "SWE");
  assert.equal(r.tokensEstimated, false);

  const forced = energyReport({ rounds: [{ usage: { outputTokens: 500 } }], provider: p, model: "llama-3.3-70b", settings: { co2Zone: "USA" } });
  close(forced.g.mid, (0.330 * 338) / 1000);

  const unknown = energyReport({ rounds: [{ usage: null, chars: 2000, latencySec: 0 }], provider: { baseUrl: "https://api.openai.com/v1" }, model: "gpt-4o" });
  assert.equal(unknown.tokens, 500);
  assert.equal(unknown.tokensEstimated, true);
  assert.equal(unknown.size, null);
  assert.ok(unknown.wh.min < unknown.wh.max);
  assert.ok(unknown.wh.min <= unknown.wh.mid && unknown.wh.mid <= unknown.wh.max);

  // plusieurs appels au modèle dans le même tour (outils) : additionnés
  const two = energyReport({ rounds: [{ usage: { outputTokens: 300 } }, { usage: { outputTokens: 200 } }], provider: p, model: "llama-3.3-70b" });
  assert.equal(two.tokens, 500);
});

test("bilan : chiffres du fournisseur (OpenGateLLM / Albert, usage.carbon) repris tels quels", () => {
  const usage = normalizeUsage({ prompt_tokens: 20, completion_tokens: 120, carbon: { kWh: { min: 0.0001, max: 0.0002 }, kgCO2eq: { min: 0.00001, max: 0.00002 } } });
  assert.deepEqual(usage, { inputTokens: 20, outputTokens: 120, kWh: { min: 0.0001, max: 0.0002 }, kgCO2eq: { min: 0.00001, max: 0.00002 } });
  const r = energyReport({ rounds: [{ usage }, { usage }], provider: { name: "Albert", baseUrl: "https://albert.api.etalab.gouv.fr/v1" }, model: "mistral-small" });
  assert.equal(r.source, "provider");
  assert.equal(r.co2Source, "provider");
  close(r.wh.min, 0.2);
  close(r.wh.max, 0.4);
  close(r.g.max, 0.04);
  // énergie fournie sans CO2 : CO2 calculé avec la zone
  const r2 = energyReport({ rounds: [{ usage: normalizeUsage({ completion_tokens: 10, carbon: { kWh: { min: 0.001, max: 0.001 } } }) }], provider: { baseUrl: "https://albert.api.etalab.gouv.fr/v1" }, model: "x" });
  assert.equal(r2.source, "provider");
  assert.equal(r2.co2Source, "zone");
  close(r2.g.mid, 0.045);
});

test("analogies et mise en forme en français", () => {
  const a = analogies(0.33, 0.11);
  assert.equal(a[0], "une ampoule LED de 10 W allumée 2 min");
  assert.match(a[1], /^2,2 % d'une recharge complète de smartphone/);
  assert.match(a[2], /^2,2 m en voiture électrique/);
  assert.match(a.at(-1), /^pour le CO₂ : 1,1 m parcourus par une voiture neuve moyenne/);
  assert.ok(analogies(20, 1).some((x) => /bouillir 1 L d'eau/.test(x)));
  assert.equal(formatWh(0.33), "0,33 Wh");
  assert.equal(formatWh(0.0004), "< 0,001 Wh");
  assert.equal(formatWh(1500), "1,5 kWh");
  assert.equal(formatG(0.0149), "0,015 g CO₂e");
  assert.equal(formatRange({ min: 0.3, max: 0.3, mid: 0.3 }, formatWh), "≈ 0,3 Wh");
  assert.equal(formatRange({ min: 0.06, max: 2.4, mid: 0.38 }, formatWh), "0,06 Wh à 2,4 Wh");
  assert.deepEqual(sumReports([{ wh: { mid: 1 }, g: { mid: 2 } }, null, { wh: { mid: 3 }, g: { mid: 4 } }]), { wh: 4, g: 6, n: 2 });
});

test("flux : nombre de tokens et carbone lus dans le dernier fragment (OpenAI-compatible) et chez Anthropic", async () => {
  const bodies = [];
  const srv = await listen(async (req, res) => {
    const body = await readBody(req);
    bodies.push(body);
    const s = sse(res);
    if (req.url.startsWith("/v1/messages")) {
      s.send({ type: "message_start", message: { usage: { input_tokens: 12, output_tokens: 1 } } });
      s.send({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } });
      s.send({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Salut" } });
      s.send({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 42 } });
      s.send({ type: "message_stop" });
    } else {
      s.send({ choices: [{ delta: { content: "Bonjour" } }] });
      s.send({ choices: [{ delta: {}, finish_reason: "stop" }] });
      s.send({ choices: [], usage: { prompt_tokens: 9, completion_tokens: 77, carbon: { kWh: { min: 1e-4, max: 2e-4 }, kgCO2eq: { min: 1e-5, max: 2e-5 } } } });
      s.send("[DONE]");
    }
    s.end();
  });
  try {
    const o = await chat({ provider: { type: "openai", baseUrl: srv.url + "/v1", token: "t" }, model: "m", messages: [{ role: "user", content: "x" }] });
    assert.equal(o.content, "Bonjour");
    assert.deepEqual(o.usage, { inputTokens: 9, outputTokens: 77, kWh: { min: 1e-4, max: 2e-4 }, kgCO2eq: { min: 1e-5, max: 2e-5 } });
    assert.equal(bodies[0].stream_options, undefined); // jamais envoyé à un serveur autre qu'OpenAI
    const a = await chat({ provider: { type: "anthropic", baseUrl: srv.url, token: "t" }, model: "claude-x", messages: [{ role: "user", content: "x" }] });
    assert.equal(a.usage.inputTokens, 12);
    assert.equal(a.usage.outputTokens, 42);
  } finally {
    await srv.close();
  }
});

test("méthode SAEF : classes de taille et forfaits par 1 000 tokens", () => {
  assert.equal(saefClass(modelSize("llama-3.1-8b")), "A");
  assert.equal(saefClass(modelSize("mixtral-8x7b")), "A"); // 12,9 Md actifs : classé A par la méthode
  assert.equal(saefClass(modelSize("qwen3-30b-a3b")), "A");
  assert.equal(saefClass(modelSize("gpt-oss-120b")), "A");
  assert.equal(saefClass(modelSize("mistral-small")), "B");
  assert.equal(saefClass(modelSize("llama-3.3-70b")), "B");
  assert.equal(saefClass(modelSize("llama-4-maverick")), "B"); // 17 Md actifs
  assert.equal(saefClass(modelSize("deepseek-r1")), "C"); // 37 Md actifs
  assert.equal(saefClass(modelSize("llama-3.1-405b")), "C");
  assert.equal(saefClass(null), "C"); // modèle fermé

  const p = { baseUrl: "https://api.openai.com/v1" };
  const r = energyReport({ rounds: [{ usage: { outputTokens: 500 } }], provider: p, model: "llama-3.3-70b", settings: { energyMethod: "saef" } });
  assert.equal(r.method, "saef");
  assert.equal(r.saefClass, "B");
  close(r.wh.min, 0.029);
  close(r.wh.max, 0.081);
  close(r.g.max, (0.081 * 338) / 1000);
  const closed = energyReport({ rounds: [{ usage: { outputTokens: 1000 } }], provider: p, model: "gpt-4o", settings: { energyMethod: "saef" } });
  assert.deepEqual([closed.wh.min, closed.wh.max], [SAEF_CLASSES.C.low, SAEF_CLASSES.C.high]);
  // méthode inconnue -> EcoLogits ; chiffres du fournisseur prioritaires sauf si désactivé
  assert.equal(energyReport({ rounds: [{ usage: { outputTokens: 10 } }], provider: p, model: "x", settings: { energyMethod: "?" } }).method, "ecologits");
  const usage = normalizeUsage({ completion_tokens: 1000, carbon: { kWh: { min: 0.001, max: 0.001 }, kgCO2eq: { min: 0.0001, max: 0.0001 } } });
  assert.equal(energyReport({ rounds: [{ usage }], provider: p, model: "llama-3.3-70b", settings: { energyMethod: "saef" } }).method, "provider");
  const own = energyReport({ rounds: [{ usage }], provider: p, model: "llama-3.3-70b", settings: { energyMethod: "saef", energyPreferProvider: false } });
  assert.equal(own.method, "saef");
  assert.equal(own.co2Source, "zone");
  close(own.wh.max, 0.162);
});
