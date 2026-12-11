// Feature 020 : bilan énergie / CO2 cumulé. Journal local agrégé par jour et par « fournisseur · modèle »,
// indépendant de l'historique (supprimer une conversation ne fausse pas le bilan). Valeurs centrales des fourchettes.

export const MAX_DAYS = 400;
const pad = (n) => String(n).padStart(2, "0");
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const zero = () => ({ n: 0, wh: 0, g: 0, tokens: 0 });
const addTo = (a, b) => {
  a.n += b.n;
  a.wh += b.wh;
  a.g += b.g;
  a.tokens += b.tokens;
  return a;
};
const round = (x) => Math.round(x * 1e6) / 1e6;

/** Ajoute le bilan d'une réponse (rapport de energyReport) ; renvoie un nouveau journal. */
export function addToLog(log, report, now = new Date()) {
  if (!report?.wh || !Number.isFinite(report.wh.mid)) return log;
  const days = { ...(log?.days ?? {}) };
  const key = dayKey(now);
  const who = `${report.providerName || "fournisseur"} · ${report.model || "modèle"}`;
  const day = { ...(days[key] ?? {}) };
  const cur = { ...(day[who] ?? zero()) };
  addTo(cur, { n: 1, wh: report.wh.mid, g: report.g?.mid ?? 0, tokens: report.tokens ?? 0 });
  day[who] = { n: cur.n, wh: round(cur.wh), g: round(cur.g), tokens: cur.tokens };
  days[key] = day;
  const limit = new Date(now);
  limit.setDate(limit.getDate() - MAX_DAYS);
  const min = dayKey(limit);
  for (const k of Object.keys(days)) if (k < min) delete days[k];
  return { version: 1, days };
}

const sumDay = (day) => Object.values(day ?? {}).reduce((a, v) => addTo(a, v), zero());
const clean = (s) => ({ n: s.n, wh: round(s.wh), g: round(s.g), tokens: s.tokens });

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
  const lines = ["jour;fournisseur et modèle;réponses;Wh;g CO2e;tokens"];
  for (const k of Object.keys(log?.days ?? {}).sort().reverse())
    for (const [who, v] of Object.entries(log.days[k])) lines.push([k, who.replace(/;/g, ","), v.n, num(v.wh), num(v.g), v.tokens].join(";"));
  return lines.join("\n") + "\n";
}
