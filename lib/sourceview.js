// Feature 027 : source précise — surlignage des mots de la recherche, texte d'un document reconstitué à partir de
// ses extraits (chevauchements retirés). Fonctions pures : l'affichage se fait par éléments du DOM.
import { fold } from "./history.js";

const STOP = new Set("les des une pour dans avec sur par que qui est sont aux ces ses son sa leur mais plus pas the and for are with this that from".split(" "));

// Racine approximative (pluriels, terminaisons verbales courantes) : « contrôler » trouve « contrôle ».
const stem = (w) => {
  const r = w.replace(/(ements?|ations?|ements|euses?|eurs?|ent|ees?|er|ez|es|s|e)$/, "");
  return r.length >= 4 ? r : w;
};

/** Racines des mots significatifs d'une recherche (3 lettres et plus, mots vides écartés), sous forme « pliée ». */
export function queryWords(query) {
  return [...new Set(fold(query).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !STOP.has(w)).map(stem))];
}

/** Découpe un texte en morceaux : chaînes et { mark } pour les mots de la recherche (accents et casse ignorés). */
export function highlightParts(text, query) {
  const words = queryWords(query);
  const s = String(text ?? "");
  if (!words.length || !s) return [s];
  // Texte « plié » (accents, casse, ligatures) + correspondance position pliée → caractère d'origine
  const chars = [...s];
  let folded = "";
  const origin = [];
  chars.forEach((ch, i) => {
    const f = fold(ch) || ch;
    folded += f;
    for (let k = 0; k < f.length; k++) origin.push(i);
  });
  origin.push(chars.length);
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})[\\p{L}\\p{N}]*`, "gu");
  const out = [];
  let pos = 0;
  for (const m of folded.matchAll(re)) {
    const start = origin[m.index];
    const end = origin[m.index + m[0].length - 1] + 1;
    if (start < pos) continue;
    if (start > pos) out.push(chars.slice(pos, start).join(""));
    out.push({ mark: chars.slice(start, end).join("") });
    pos = end;
  }
  if (pos < chars.length) out.push(chars.slice(pos).join(""));
  return out;
}

/** Retire le chevauchement entre extraits consécutifs (fin du précédent = début du suivant). */
export function mergeChunks(chunks, maxOverlap = 4000) {
  return chunks.map((c, i) => {
    if (i === 0) return { ...c };
    const prev = chunks[i - 1].text;
    const next = c.text;
    let k = Math.min(prev.length, next.length - 1, maxOverlap);
    for (; k > 10; k--) if (prev.endsWith(next.slice(0, k))) break;
    return { ...c, text: k > 10 ? next.slice(k).replace(/^\s+/, "") : next };
  });
}
