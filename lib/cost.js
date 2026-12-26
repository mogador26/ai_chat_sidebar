// Feature 040 : coût en euros d'une réponse, d'après les tarifs saisis par l'utilisateur pour chaque fournisseur
// (€ par million de tokens, entrée et sortie). Calcul local ; tokens renvoyés par l'API ou estimés (≈ 4 caractères).

/** « 0,15 » / « 0.15 » → 0.15 ; vide ou invalide → null. */
export function parsePrice(v) {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? v : null;
  const s = String(v ?? "").trim().replace(/\s/g, "").replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Tarifs nettoyés : [{ model, in, out }] (« * » = tous les modèles sans ligne propre). */
export function cleanPrices(list) {
  return (Array.isArray(list) ? list : [])
    .map((p) => ({ model: String(p?.model ?? "").trim() || "*", in: parsePrice(p?.in), out: parsePrice(p?.out) }))
    .filter((p) => p.in != null || p.out != null)
    .map((p) => ({ ...p, in: p.in ?? 0, out: p.out ?? 0 }));
}

/** Tarif applicable au modèle (ligne exacte, sinon « * »), ou null. */
export function priceFor(provider, model) {
  const list = cleanPrices(provider?.prices);
  const m = String(model ?? "").toLowerCase();
  return list.find((p) => p.model.toLowerCase() === m) ?? list.find((p) => p.model === "*") ?? null;
}

const est = (chars) => Math.ceil((chars || 0) / 4);

/**
 * Coût d'un tour (un élément par appel au modèle : { usage, chars, inputChars }).
 * @returns {{eur:number, estimated:boolean, inputTokens:number, outputTokens:number}|null}
 */
export function costOf(rounds, price) {
  if (!price || !rounds?.length) return null;
  let inT = 0;
  let outT = 0;
  let estimated = false;
  for (const r of rounds) {
    const i = r.usage?.inputTokens;
    const o = r.usage?.outputTokens;
    if (i != null) inT += i;
    else (inT += est(r.inputChars)), (estimated = true);
    if (o != null) outT += o;
    else (outT += est(r.chars)), (estimated = true);
  }
  const eur = (inT * price.in + outT * price.out) / 1e6;
  return { eur: Math.round(eur * 1e8) / 1e8, estimated, inputTokens: inT, outputTokens: outT };
}

/** « ≈ 0,0021 € », « ≈ 1,25 € ». */
export function formatEur(eur) {
  if (!Number.isFinite(eur)) return "";
  const digits = eur === 0 ? 2 : eur < 0.01 ? Math.min(6, 2 - Math.floor(Math.log10(eur)) + 1) : 2;
  return `${eur.toLocaleString("fr-FR", { minimumFractionDigits: Math.min(digits, 2), maximumFractionDigits: digits })} €`;
}
