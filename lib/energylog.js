// Feature 020 : bilan énergie / CO2 cumulé. Journal local agrégé par jour et par « fournisseur · modèle »,
// indépendant de l'historique (supprimer une conversation ne fausse pas le bilan). Valeurs centrales des fourchettes.

export const MAX_DAYS = 400;
const pad = (n) => String(n).padStart(2, "0");
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const zero = () => ({ n: 0, wh: 0, g: 0, tokens: 0, eur: 0 });
const addTo = (a, b) => {
  a.n += b.n;
  a.wh += b.wh;
  a.g += b.g;
  a.tokens += b.tokens;
  a.eur += b.eur ?? 0; // coût en euros (feature 040), absent des entrées antérieures
  return a;
};
const round = (x) => Math.round(x * 1e6) / 1e6;

/** Ajoute le bilan d'une réponse (rapport de energyReport) ; renvoie un nouveau journal. */
export function addToLog(log, report, now = new Date()) {
  const hasWh = !!report?.wh && Number.isFinite(report.wh.mid);
  const hasEur = Number.isFinite(report?.eur); // coût seul possible : indicateur énergie masqué (feature 040)
  if (!hasWh && !hasEur) return log;
  const days = { ...(log?.days ?? {}) };
  const key = dayKey(now);
  const who = `${report.providerName || "fournisseur"} · ${report.model || "modèle"}`;
  const day = { ...(days[key] ?? {}) };
  const cur = { ...zero(), ...(day[who] ?? {}) };
  addTo(cur, hasWh ? { n: 1, wh: report.wh.mid, g: report.g?.mid ?? 0, tokens: report.tokens ?? 0, eur: hasEur ? report.eur : 0 } : { n: 1, wh: 0, g: 0, tokens: 0, eur: report.eur });
  day[who] = { n: cur.n, wh: round(cur.wh), g: round(cur.g), tokens: cur.tokens, ...(cur.eur ? { eur: round(cur.eur) } : {}) };
  days[key] = day;
  const limit = new Date(now);
  limit.setDate(limit.getDate() - MAX_DAYS);
  const min = dayKey(limit);
  for (const k of Object.keys(days)) if (k < min) delete days[k];
  return { ...(log ?? {}), version: 1, days }; // autres champs (alertes du budget, feature 029) conservés
}

const sumDay = (day) => Object.values(day ?? {}).reduce((a, v) => addTo(a, v), zero());
const clean = (s) => ({ n: s.n, wh: round(s.wh), g: round(s.g), tokens: s.tokens, ...(s.eur ? { eur: round(s.eur) } : {}) });

export function summarizeLog(log, now = new Date()) {
  const days = log?.days ?? {};
  const today = dayKey(now);
  const weekStart = new Date(now);
  weekStart.setDate(weekStart.getDate() - 6);
  const wk = dayKey(weekStart);
  const month = today.slice(0, 7);
  const s = { today: zero(), week: zero(), month: zero(), total: zero() };
  const models = new Map();
  for (const [k, day] of Object.entries(days)) {
    const t = sumDay(day);
    addTo(s.total, t);
    if (k === today) addTo(s.today, t);
    if (k >= wk && k <= today) addTo(s.week, t);
    if (k.startsWith(month)) addTo(s.month, t);
    for (const [who, v] of Object.entries(day)) addTo(models.get(who) ?? models.set(who, zero()).get(who), v);
  }
  const days30 = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const k = dayKey(d);
    days30.push({ day: k, wh: round(sumDay(days[k]).wh) });
  }
  return {
    today: clean(s.today),
    week: clean(s.week),
    month: clean(s.month),
    total: clean(s.total),
    byModel: [...models].map(([key, v]) => ({ key, ...clean(v) })).sort((a, b) => b.wh - a.wh),
    days30,
  };
}

const num = (x) => String(round(x)).replace(".", ",");
export function logToCsv(log) {
  const lines = ["jour;fournisseur et modèle;réponses;Wh;g CO2e;tokens;€"];
  for (const k of Object.keys(log?.days ?? {}).sort().reverse())
    for (const [who, v] of Object.entries(log.days[k])) lines.push([k, who.replace(/;/g, ","), v.n, num(v.wh), num(v.g), v.tokens, v.eur ? num(v.eur) : ""].join(";"));
  return lines.join("\n") + "\n";
}

// ---- Budget mensuel et modèle plus léger (feature 029) -------------------------------------------------

export const BUDGET_THRESHOLDS = [0.8, 1];
export const monthKey = (d) => dayKey(d).slice(0, 7);

/** Énergie du mois (Wh, valeurs centrales). */
export function monthWh(log, now = new Date()) {
  const m = monthKey(now);
  let wh = 0;
  for (const [k, day] of Object.entries(log?.days ?? {})) if (k.startsWith(m)) for (const v of Object.values(day)) wh += v.wh;
  return Math.round(wh * 1e6) / 1e6;
}

/** Seuils du budget franchis par ce nouvel enregistrement et pas encore signalés ce mois-ci. */
export function newBudgetAlerts(log, budgetWh, now = new Date()) {
  if (!(budgetWh > 0)) return { alerts: [], log };
  const m = monthKey(now);
  const done = new Set(log?.alerts?.[m] ?? []);
  const ratio = monthWh(log, now) / budgetWh;
  const alerts = BUDGET_THRESHOLDS.filter((t) => ratio >= t && !done.has(t));
  if (!alerts.length) return { alerts, log, ratio };
  return { alerts, ratio, log: { ...log, alerts: { [m]: [...done, ...alerts] } } }; // seul le mois courant est gardé
}

/**
 * Question « simple » (courte, sans fichier, page, outil ni code) traitée par un modèle nettement plus gros qu'un
 * autre modèle du même fournisseur : propose ce dernier. `sizeOf(id)` → { active } (milliards de paramètres) ou null.
 */
export function lighterModel({ model, models, question, hadContext = false, usedTools = false, sizeOf }) {
  const q = String(question ?? "");
  if (hadContext || usedTools || q.length > 300 || /```|\n.*\n.*\n/.test(q)) return null;
  const cur = sizeOf(model)?.active;
  if (!cur) return null;
  const cands = (models ?? [])
    .map((id) => (typeof id === "string" ? id : id?.id))
    .filter((id) => id && id !== model && !/embed|rerank|whisper|tts|vision-only|guard/i.test(id))
    .map((id) => ({ id, active: sizeOf(id)?.active }))
    .filter((c) => c.active >= 3 && c.active * 4 <= cur)
    .sort((a, b) => b.active - a.active);
  return cands.length ? { model: cands[0].id, ratio: Math.round(cur / cands[0].active) } : null;
}

// ---- Coût en euros (feature 040) -------------------------------------------------------------------------

/** Coût du mois (€). */
export function monthEur(log, now = new Date()) {
  const m = monthKey(now);
  let eur = 0;
  for (const [k, day] of Object.entries(log?.days ?? {})) if (k.startsWith(m)) for (const v of Object.values(day)) eur += v.eur ?? 0;
  return Math.round(eur * 1e6) / 1e6;
}

/** Seuils du budget mensuel en euros franchis pour la première fois ce mois-ci (mêmes seuils que l'énergie). */
export function newCostAlerts(log, budgetEur, now = new Date()) {
  if (!(budgetEur > 0)) return { alerts: [], log };
  const m = monthKey(now);
  const done = new Set(log?.costAlerts?.[m] ?? []);
  const ratio = monthEur(log, now) / budgetEur;
  const alerts = BUDGET_THRESHOLDS.filter((t) => ratio >= t && !done.has(t));
  if (!alerts.length) return { alerts, log, ratio };
  return { alerts, ratio, log: { ...log, costAlerts: { [m]: [...done, ...alerts] } } };
}
