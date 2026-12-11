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
  assert.equal(csv.split("\n")[0], "jour;fournisseur et modèle;réponses;Wh;g CO2e;tokens");
  assert.match(csv, /^2026-12-11;Mock · m1;1;1;0,5;100$/m);
});
