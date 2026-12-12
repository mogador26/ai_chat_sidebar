// Feature 033 : pages capturées à jour — relecture d'une page enregistrée dans la base documentaire, comparaison
// tolérante (ressemblance des suites de 3 mots) et remplacement de la version enregistrée.
import * as ragdb from "./ragdb.js";
import { mergeChunks } from "./sourceview.js";
import { webFetch } from "./web.js";

export const SAME_THRESHOLD = 0.85;
const MAX_CHARS = 2_000_000;

const words = (s) => String(s ?? "").toLowerCase().normalize("NFC").match(/[\p{L}\p{N}]+/gu) ?? [];
function trigrams(s) {
  const w = words(s);
  const set = new Set();
  if (w.length < 3) {
    if (w.length) set.add(w.join(" "));
    return set;
  }
  for (let i = 0; i + 2 < w.length; i++) set.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
  return set;
}

/** Ressemblance de deux textes (indice de Jaccard sur les suites de 3 mots) : 1 = identiques, 0 = rien en commun. */
export function similarity(a, b) {
  const A = trigrams(a);
  const B = trigrams(b);
  if (!A.size && !B.size) return 1;
  let inter = 0;
  for (const g of A) if (B.has(g)) inter++;
  return inter / (A.size + B.size - inter);
}

/** Pages pouvant être mises à jour : capturées depuis le navigateur (pas les extraits sélectionnés), avec une adresse web. */
export const isRefreshable = (d) => d?.source === "page" && /^https?:\/\//i.test(d.url ?? "");

/** Texte enregistré d'un document (extraits recousus, chevauchements retirés). */
export async function storedText(docId) {
  const r = await ragdb.documentChunks(docId);
  return r ? mergeChunks(r.chunks).map((c) => c.text).join(" ") : "";
}

/**
 * Relit la page et la compare à la version enregistrée.
 * @returns {Promise<{status:"same"|"changed"|"error", similarity?:number, page?:{title,url,text}, error?:string}>}
 */
export async function checkPage(doc, { fetchPage = (url) => webFetch(url, { maxChars: MAX_CHARS }) } = {}) {
  let page;
  try {
    page = await fetchPage(doc.url);
    if (!page?.text?.trim()) throw new Error("page vide (contenu chargé par script ou réservé aux personnes connectées ?)");
  } catch (e) {
    return { status: "error", error: e.message || String(e) };
  }
  const sim = similarity(await storedText(doc.id), page.text);
  return { status: sim >= SAME_THRESHOLD ? "same" : "changed", similarity: sim, page };
}

/** Remplace la version enregistrée par le contenu relu (même nom, même adresse ; date de capture renouvelée). */
export async function replacePage(collectionId, doc, page, opts = {}) {
  return ragdb.addDocument(collectionId, { name: doc.name, text: page.text, url: doc.url, source: "page" }, { ...opts, replaceUrl: true });
}

export const changeLabel = (sim) => `environ ${Math.max(1, Math.round((1 - sim) * 100))} % du texte a changé`;
