// Feature 037 : journal local des envois — métadonnées seulement, jamais de contenu. Fonctions pures ; le stockage
// (chiffré) est dans storage.js.

export const MAX_ENTRIES = 10000;
export const DEFAULT_KEEP_DAYS = 400;
const DAY = 86400000;

const OUTCOMES = { ok: "réussi", error: "erreur", aborted: "interrompu", refused: "refus local (documents uniquement)" };

/** Entrée normalisée : seuls ces champs sont gardés (aucun texte libre venant de la conversation). */
export function makeEntry(e) {
  const num = (v) => (Number.isFinite(v) ? v : null);
  const str = (v, n = 120) => String(v ?? "").slice(0, n);
  return {
    at: num(e.at) ?? Date.now(),
    provider: str(e.provider),
    host: str(e.host, 200),
    model: str(e.model),
    assistant: str(e.assistant),
    local: !!e.local,
    tokensIn: num(e.tokensIn),
    redacted: num(e.redacted) ?? 0,
    tools: [...new Set((e.tools ?? []).map((t) => str(t, 80)))].slice(0, 30),
    sources: num(e.sources) ?? 0,
    outcome: OUTCOMES[e.outcome] ? e.outcome : "ok",
    wh: num(e.wh),
    eur: num(e.eur),
  };
}

/** Entrées triées, plus récentes d'abord, limitées par la durée de conservation et le nombre maximal. */
export function pruneLog(entries, { retentionDays = 0, now = Date.now() } = {}) {
  const keep = retentionDays > 0 ? retentionDays : DEFAULT_KEEP_DAYS;
  const min = now - keep * DAY;
  return (entries ?? []).filter((e) => e.at >= min).sort((a, b) => b.at - a.at).slice(0, MAX_ENTRIES);
}

const pad = (n) => String(n).padStart(2, "0");
const stamp = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};
const dec = (v) => (v == null ? "" : String(Math.round(v * 1e6) / 1e6).replace(".", ","));
const cell = (v) => {
  const t = String(v ?? "");
  return /[;"\n\r]/.test(t) || /^[=+\-@]/.test(t) ? `"${t.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : t;
};

export const outcomeLabel = (o) => OUTCOMES[o] ?? o;

export function sendLogToCsv(entries) {
  const head = ["date", "fournisseur", "hôte", "modèle", "assistant", "local", "tokens envoyés (estimés)", "données masquées", "outils", "sources", "résultat", "Wh", "€"];
  const lines = [head.join(";")];
  for (const e of entries ?? [])
    lines.push([stamp(e.at), e.provider, e.host, e.model, e.assistant, e.local ? "oui" : "non", e.tokensIn ?? "", e.redacted, e.tools.join(", "), e.sources, outcomeLabel(e.outcome), dec(e.wh), dec(e.eur)].map(cell).join(";"));
  return "\ufeff" + lines.join("\r\n") + "\r\n";
}
