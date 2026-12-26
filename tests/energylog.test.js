// Feature 020 : bilan énergie / CO2 cumulé (journal local agrégé par jour et par modèle).
import test from "node:test";
import assert from "node:assert/strict";
import { addToLog, summarizeLog, logToCsv, dayKey, MAX_DAYS } from "../lib/energylog.js";

const rep = (wh, g, tokens, model = "m1", providerName = "Mock") => ({ wh: { min: wh / 2, mid: wh, max: wh * 2 }, g: { min: g / 2, mid: g, max: g * 2 }, tokens, model, providerName });

test("journal : agrégation par jour et par modèle, valeurs centrales, purge au-delà de 400 jours", () => {
  const d = (s) => new Date(`${s}T12:00:00`);
  let log = {};
  log = addToLog(log, rep(1, 0.5, 100), d("2026-12-11"));
  log = addToLog(log, rep(2, 1, 200), d("2026-12-11"));
  log = addToLog(log, rep(4, 2, 50, "m2", "Autre"), d("2026-12-11"));
  log = addToLog(log, rep(10, 5, 1000), d("2026-12-01"));
  assert.deepEqual(log.days["2026-12-11"]["Mock · m1"], { n: 2, wh: 3, g: 1.5, tokens: 300 });
  assert.equal(dayKey(d("2026-01-05")), "2026-01-05");
  log = addToLog(log, rep(1, 1, 1), d("2025-01-01"));
  log = addToLog(log, rep(1, 1, 1), d("2026-12-12"));
  assert.ok(!("2025-01-01" in log.days), `purge au-delà de ${MAX_DAYS} jours`);
  assert.equal(addToLog(log, { wh: null }, d("2026-12-12")), log, "bilan vide ignoré");
});

test("synthèse : aujourd'hui, 7 jours, mois, total = somme des enregistrements ; par modèle ; 30 derniers jours", () => {
  const d = (s) => new Date(`${s}T12:00:00`);
  let log = {};
  log = addToLog(log, rep(1, 0.5, 100), d("2026-12-11"));
  log = addToLog(log, rep(4, 2, 50, "m2", "Autre"), d("2026-12-11"));
  log = addToLog(log, rep(10, 5, 1000), d("2026-12-06"));
  log = addToLog(log, rep(100, 50, 9000), d("2026-11-20"));
  const s = summarizeLog(log, d("2026-12-11"));
  assert.deepEqual(s.today, { n: 2, wh: 5, g: 2.5, tokens: 150 });
  assert.deepEqual(s.week, { n: 3, wh: 15, g: 7.5, tokens: 1150 });
  assert.deepEqual(s.month, { n: 3, wh: 15, g: 7.5, tokens: 1150 });
  assert.deepEqual(s.total, { n: 4, wh: 115, g: 57.5, tokens: 10150 });
  assert.deepEqual(s.byModel.map((m) => [m.key, m.n, m.wh]), [["Mock · m1", 3, 111], ["Autre · m2", 1, 4]]);
  assert.equal(s.days30.length, 30);
  assert.deepEqual(s.days30.at(-1), { day: "2026-12-11", wh: 5 });
  assert.equal(s.days30[0].day, "2026-11-12");
  const csv = logToCsv(log);
  assert.equal(csv.split("\n")[0], "jour;fournisseur et modèle;réponses;Wh;g CO2e;tokens;€");
  assert.match(csv, /^2026-12-11;Mock · m1;1;1;0,5;100;$/m);
});

// ---- Feature 029 : budget mensuel et modèle plus léger ----------------------------------------------------

import { monthWh, newBudgetAlerts, lighterModel } from "../lib/energylog.js";
import { modelSize } from "../lib/energy.js";

test("budget : cumul du mois, seuils 80 % puis 100 % signalés une seule fois par mois", () => {
  const d = (s) => new Date(`${s}T12:00:00`);
  let log = addToLog({}, rep(70, 1, 1), d("2026-12-03"));
  log = addToLog(log, rep(500, 1, 1), d("2026-11-30"));
  assert.equal(monthWh(log, d("2026-12-10")), 70);
  let r = newBudgetAlerts(log, 100, d("2026-12-10"));
  assert.deepEqual(r.alerts, []);
  log = addToLog(r.log, rep(15, 1, 1), d("2026-12-10"));
  r = newBudgetAlerts(log, 100, d("2026-12-10"));
  assert.deepEqual(r.alerts, [0.8]);
  log = addToLog(r.log, rep(1, 1, 1), d("2026-12-10"));
  assert.deepEqual(newBudgetAlerts(log, 100, d("2026-12-10")).alerts, [], "80 % déjà signalé");
  log = addToLog(log, rep(30, 1, 1), d("2026-12-11"));
  r = newBudgetAlerts(log, 100, d("2026-12-11"));
  assert.deepEqual(r.alerts, [1]);
  assert.deepEqual(newBudgetAlerts(r.log, 100, d("2027-01-02")).alerts, [], "nouveau mois : compteur repart de zéro");
  assert.deepEqual(newBudgetAlerts(log, 0, d("2026-12-11")).alerts, [], "sans budget");
});

test("modèle plus léger : seulement pour une question simple, modèle ≥ 4 fois plus petit du même fournisseur", () => {
  const models = ["llama-3.3-70b-instruct", "llama-3.1-8b-instruct", "gemma-3-1b-it", "bge-m3-embed"];
  assert.deepEqual(lighterModel({ model: "llama-3.3-70b-instruct", models, question: "Capitale du Portugal ?", sizeOf: modelSize }), { model: "llama-3.1-8b-instruct", ratio: 9 });
  assert.equal(lighterModel({ model: "llama-3.3-70b-instruct", models, question: "x".repeat(400), sizeOf: modelSize }), null, "question longue");
  assert.equal(lighterModel({ model: "llama-3.3-70b-instruct", models, question: "Corrige ```js\nx\n```", sizeOf: modelSize }), null, "code");
  assert.equal(lighterModel({ model: "llama-3.3-70b-instruct", models, question: "Résume", hadContext: true, sizeOf: modelSize }), null, "page ou fichiers joints");
  assert.equal(lighterModel({ model: "llama-3.3-70b-instruct", models, question: "Météo ?", usedTools: true, sizeOf: modelSize }), null, "outils utilisés");
  assert.equal(lighterModel({ model: "llama-3.1-8b-instruct", models, question: "Bonjour", sizeOf: modelSize }), null, "déjà petit");
  assert.equal(lighterModel({ model: "modele-inconnu", models, question: "Bonjour", sizeOf: modelSize }), null, "taille inconnue");
});

// ---- Feature 040 : coût en euros -------------------------------------------------------------------------

import { monthEur, newCostAlerts } from "../lib/energylog.js";
import { priceFor, costOf, cleanPrices, parsePrice, formatEur } from "../lib/cost.js";

test("coût : tarif par modèle ou « * », tokens de l'API sinon estimés, formatage", () => {
  const p = { prices: [{ model: "*", in: "0,10", out: "0,40" }, { model: "Gros", in: 2, out: 8 }, { model: "", in: "", out: "" }] };
  assert.deepEqual(cleanPrices(p.prices), [{ model: "*", in: 0.1, out: 0.4 }, { model: "Gros", in: 2, out: 8 }]);
  assert.deepEqual(priceFor(p, "gros"), { model: "Gros", in: 2, out: 8 });
  assert.deepEqual(priceFor(p, "petit"), { model: "*", in: 0.1, out: 0.4 });
  assert.equal(priceFor({ prices: [] }, "x"), null);
  assert.equal(parsePrice("abc"), null);
  const exact = costOf([{ usage: { inputTokens: 1_000_000, outputTokens: 500_000 } }], { in: 2, out: 8 });
  assert.deepEqual(exact, { eur: 6, estimated: false, inputTokens: 1_000_000, outputTokens: 500_000 });
  const guess = costOf([{ usage: null, inputChars: 4000, chars: 400 }, { usage: { inputTokens: 10, outputTokens: 5 } }], { in: 1, out: 1 });
  assert.equal(guess.estimated, true);
  assert.equal(guess.inputTokens, 1010);
  assert.equal(guess.outputTokens, 105);
  assert.equal(formatEur(0.0021), "0,0021 €");
  assert.equal(formatEur(1.256), "1,26 €");
});

test("coût : journal (avec ou sans énergie), mois, alertes du budget en euros, CSV", () => {
  const now = new Date(2026, 11, 26, 12);
  let log = addToLog({ version: 1, days: {} }, { providerName: "P", model: "m", wh: { mid: 1 }, g: { mid: 1 }, tokens: 10, eur: 0.6 }, now);
  log = addToLog(log, { providerName: "P", model: "m", eur: 0.3 }, now); // indicateur énergie masqué
  assert.deepEqual(log.days["2026-12-26"]["P · m"], { n: 2, wh: 1, g: 1, tokens: 10, eur: 0.9 });
  assert.equal(monthEur(log, now), 0.9);
  const a = newCostAlerts(log, 1, now);
  assert.deepEqual(a.alerts, [0.8]);
  assert.deepEqual(newCostAlerts(a.log, 1, now).alerts, [], "une seule alerte par seuil et par mois");
  assert.equal(summarizeLog(log, now).month.eur, 0.9);
  assert.match(logToCsv(log), /^2026-12-26;P · m;2;1;1;10;0,9$/m);
});
