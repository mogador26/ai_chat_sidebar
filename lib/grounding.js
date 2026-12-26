// Feature 036 : mode « documents uniquement » — pertinence des extraits (mots communs), consigne au modèle et
// contrôle local des citations de la réponse. Fonctions pures.
import { queryWords } from "./sourceview.js";

/** Extraits qui partagent au moins un mot significatif (racine, sans accents ni casse) avec la question. */
export function relevantResults(results, question) {
  const words = queryWords(question);
  if (!words.length) return results ?? [];
  return (results ?? []).filter((r) => {
    const have = new Set(queryWords(`${r.text ?? ""} ${r.docName ?? ""}`));
    return words.some((w) => have.has(w));
  });
}

export const STRICT_INSTRUCTIONS =
  "MODE DOCUMENTS UNIQUEMENT. Réponds exclusivement à partir des extraits documentaires fournis ci-dessous, sans " +
  "connaissances extérieures. Chaque phrase qui affirme un fait doit se terminer par sa source sous la forme [n]. " +
  "Si les extraits ne permettent pas de répondre, ou seulement en partie, dis-le explicitement : « Je ne trouve pas " +
  "cette information dans les documents. » N'invente aucune source.";

export const NO_SOURCE_PREFIX = "Je ne trouve pas d'information sur ce sujet dans vos documents";

/** Réponse locale quand aucun extrait pertinent n'est trouvé (aucun appel au modèle). */
export function noSourceAnswer(collectionNames = []) {
  const where = collectionNames.length ? ` (${collectionNames.map((n) => `« ${n} »`).join(", ")})` : "";
  return `${NO_SOURCE_PREFIX}${where}.\n\nLe mode « documents uniquement » est actif : reformulez la question avec les termes employés dans les documents, ajoutez des documents à la collection, ou désactivez ce mode dans le panneau Outils.`;
}

const CITE_RE = /\[(\d+(?:\s*[,;–-]\s*\d+)*)\]/g;
const SKIP_RE = /je ne (?:trouve|dispose) pas|n'est pas (?:mentionn|précis|indiqu)|ne (?:précisent|mentionnent|contiennent) pas|aucun(?:e)? (?:information|extrait|source)/i;

/** Phrases d'une réponse Markdown, hors code, titres, tableaux et lignes de sources. */
function sentences(md) {
  const out = [];
  let inCode = false;
  for (const raw of String(md ?? "").split("\n")) {
    if (/^\s*(```|~~~)/.test(raw)) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    const line = raw.replace(/^\s*(?:[-*+]|\d+[.)]|>)\s+/, "").trim();
    if (!line || /^#{1,6}\s/.test(line) || /^\|/.test(line) || /^(sources?|références?)\s*:?\s*$/i.test(line) || /^\[\d+\]/.test(line)) continue;
    // Coupe après . ! ? suivis d'un espace (les renvois [n] restent attachés à leur phrase)
    for (const s of line.split(/(?<=[.!?](?:\s*\[[\d,;\s–-]+\])*)\s+(?=[A-ZÀ-ÖØ-Þ«"(])/u)) out.push(s.trim());
  }
  return out.filter(Boolean);
}

/**
 * Contrôle des citations : phrases affirmatives sans [n] ; renvois vers une source inexistante.
 * @returns {{uncited:string[], invalid:number[], checked:number}}
 */
export function checkCitations(md, sourceCount) {
  const uncited = [];
  const invalid = new Set();
  let checked = 0;
  for (const s of sentences(md)) {
    const nums = [...s.matchAll(CITE_RE)].flatMap((m) => m[1].split(/[,;–-]/).map((x) => parseInt(x, 10)));
    for (const n of nums) if (!(n >= 1 && n <= sourceCount)) invalid.add(n);
    const plain = s.replace(CITE_RE, "").trim();
    if (plain.length < 25 || /:$/.test(plain) || SKIP_RE.test(plain)) continue;
    checked++;
    if (!nums.length) uncited.push(plain);
  }
  return { uncited, invalid: [...invalid].sort((a, b) => a - b), checked };
}
