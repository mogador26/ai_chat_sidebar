// Feature 014 : détection et masquage des données sensibles AVANT l'envoi au fournisseur IA.
// Tout est local (expressions régulières + contrôles de validité). Les marqueurs « [E-MAIL 1] » remplacent les
// valeurs dans ce qui part ; la table marqueur → valeur reste dans la conversation enregistrée localement.
import { isLocalHost } from "./util.js";

export const TYPES = {
  email: { marker: "E-MAIL", one: "adresse e-mail", many: "adresses e-mail" },
  phone: { marker: "TÉLÉPHONE", one: "numéro de téléphone", many: "numéros de téléphone" },
  iban: { marker: "IBAN", one: "IBAN", many: "IBAN" },
  nir: { marker: "NIR", one: "numéro de sécurité sociale", many: "numéros de sécurité sociale" },
  card: { marker: "CARTE", one: "numéro de carte bancaire", many: "numéros de carte bancaire" },
  secret: { marker: "CLÉ", one: "clé d'API ou jeton", many: "clés d'API ou jetons" },
  ip: { marker: "IP", one: "adresse IP", many: "adresses IP" },
  term: { marker: "TERME", one: "terme personnel", many: "termes personnels" }, // feature 022
};

const digits = (s) => s.replace(/\D/g, "");

function ibanValid(raw) {
  const s = raw.replace(/\s/g, "").toUpperCase();
  if (s.length < 15 || s.length > 34) return false;
  const r = s.slice(4) + s.slice(0, 4);
  let m = 0;
  for (const ch of r) {
    const v = parseInt(ch, 36);
    if (Number.isNaN(v)) return false;
    for (const d of String(v)) m = (m * 10 + Number(d)) % 97;
  }
  return m === 1;
}

function nirValid(raw) {
  const s = raw.replace(/\s/g, "").toUpperCase();
  if (!/^[12]\d{2}(0[1-9]|1[0-2]|[2-9]\d)(\d{2}|2A|2B)\d{6}\d{2}$/.test(s)) return false;
  const body = s.slice(0, 13).replace("2A", "19").replace("2B", "18");
  return 97 - Number(BigInt(body) % 97n) === Number(s.slice(13));
}

function luhn(raw) {
  const d = digits(raw);
  if (d.length < 13 || d.length > 19) return false;
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let x = Number(d[d.length - 1 - i]);
    if (i % 2) {
      x *= 2;
      if (x > 9) x -= 9;
    }
    sum += x;
  }
  return sum % 10 === 0;
}

// Ordre = priorité en cas de chevauchement (un IBAN contient des chiffres qui ressemblent à un téléphone…).
const DETECTORS = [
  { type: "secret", re: /\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|xox[abpors]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|glpat-[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/g },
  { type: "email", re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g },
  { type: "iban", re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g, valid: ibanValid },
  { type: "nir", re: /\b[12] ?\d{2} ?\d{2} ?(?:\d{2}|2[AB]) ?\d{3} ?\d{3} ?\d{2}\b/g, valid: nirValid },
  { type: "card", re: /\b\d{4}(?:[ -]?\d{4}){2}[ -]?\d{1,7}\b/g, valid: luhn },
  { type: "phone", re: /(?:\+\d{1,3}[ .-]?(?:\(0\))?[ .-]?\d(?:[ .-]?\d{2}){4}|\b0[1-9](?:[ .-]?\d{2}){4})\b/g },
  { type: "ip", re: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g, valid: (v) => !/^0\.|^255\.255\./.test(v) },
];

const MARKER_RE = /\[(?:E-MAIL|TÉLÉPHONE|IBAN|NIR|CARTE|CLÉ|IP|TERME) \d+\]/g;

// ---- Termes personnels (feature 022) ----
const ACCENTS = { a: "aàâäáã", e: "eéèêë", i: "iîïíì", o: "oôöóòõ", u: "uùûüú", c: "cç", y: "yÿý", n: "nñ" };
const foldTerm = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Liste saisie (un terme par ligne ; « /motif/ » = expression régulière) → expressions de recherche. */
export function compileTerms(list) {
  const matchers = [];
  const errors = [];
  for (const raw of list ?? []) {
    const t = String(raw ?? "").trim();
    if (!t) continue;
    const m = /^\/(.+)\/$/.exec(t);
    try {
      if (m) {
        if (m[1].length > 200) throw new Error("long");
        new RegExp(m[1], "u"); // le motif seul doit être valide
        matchers.push(new RegExp(`(?<![\\p{L}\\p{N}])(?:${m[1]})(?![\\p{L}\\p{N}])`, "giu"));
        continue;
      }
    } catch {
      errors.push(`« ${t} » : motif invalide.`);
      continue;
    }
    if (t.length < 3) {
      errors.push(`« ${t} » : 3 caractères au moins.`);
      continue;
    }
    const body = [...foldTerm(t)]
      .map((ch) => (ch === " " ? "\\s+" : ACCENTS[ch] ? `[${ACCENTS[ch]}]` : ch.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&")))
      .join("");
    matchers.push(new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, "giu"));
  }
  return { matchers, errors };
}

/** Données sensibles trouvées, dans l'ordre du texte, sans chevauchement. */
export function findSensitive(text, { terms = [] } = {}) {
  const s = String(text ?? "");
  const taken = [];
  for (const m of s.matchAll(MARKER_RE)) taken.push([m.index, m.index + m[0].length]); // déjà masqué
  const out = [];
  const overlaps = (a, b) => taken.some(([x, y]) => a < y && b > x);
  // Termes personnels d'abord : ils l'emportent sur les détecteurs génériques
  for (const re of terms) {
    for (const m of s.matchAll(re)) {
      const start = m.index;
      const end = start + m[0].length;
      if (!m[0] || overlaps(start, end)) continue;
      taken.push([start, end]);
      out.push({ type: "term", value: m[0], start, end });
    }
  }
  for (const d of DETECTORS) {
    for (const m of s.matchAll(d.re)) {
      const value = m[0].trim();
      const start = m.index;
      const end = start + m[0].length;
      if (overlaps(start, end) || (d.valid && !d.valid(value))) continue;
      taken.push([start, end]);
      out.push({ type: d.type, value, start, end });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

const norm = (type, v) => (type === "email" ? v.toLowerCase() : type === "secret" ? v : type === "term" ? foldTerm(v) : v.replace(/[\s.-]/g, "").toUpperCase());

/**
 * Remplace les valeurs sensibles par des marqueurs. `map` (marqueur → valeur) est complétée : une même valeur
 * reçoit toujours le même marqueur dans la conversation.
 */
export function redact(text, map = {}, findings = findSensitive(text)) {
  const byValue = new Map(Object.entries(map).map(([mk, v]) => [`${typeOf(mk)}|${norm(typeOf(mk), v)}`, mk]));
  const next = {};
  for (const mk of Object.keys(map)) {
    const t = typeOf(mk);
    next[t] = Math.max(next[t] ?? 0, Number(mk.match(/(\d+)\]$/)[1]));
  }
  let out = "";
  let pos = 0;
  for (const f of findings) {
    const key = `${f.type}|${norm(f.type, f.value)}`;
    let mk = byValue.get(key);
    if (!mk) {
      next[f.type] = (next[f.type] ?? 0) + 1;
      mk = `[${TYPES[f.type].marker} ${next[f.type]}]`;
      byValue.set(key, mk);
      map[mk] = f.value;
    }
    out += String(text).slice(pos, f.start) + mk;
    pos = f.end;
  }
  return { text: out + String(text).slice(pos), count: findings.length, map };
}

function typeOf(marker) {
  const label = marker.slice(1, marker.lastIndexOf(" "));
  return Object.keys(TYPES).find((k) => TYPES[k].marker === label);
}

/** Découpe un texte de réponse : morceaux de texte et marqueurs connus (pour réafficher la valeur d'origine). */
export function restoreMarkers(text, map) {
  const parts = [];
  let pos = 0;
  for (const m of String(text).matchAll(MARKER_RE)) {
    if (!(m[0] in (map ?? {}))) continue;
    if (m.index > pos) parts.push(text.slice(pos, m.index));
    parts.push({ marker: m[0], value: map[m[0]] });
    pos = m.index + m[0].length;
  }
  if (pos < text.length) parts.push(text.slice(pos));
  // Fusionne les morceaux de texte consécutifs (marqueurs inconnus laissés tels quels)
  return parts.reduce((acc, p) => (typeof p === "string" && typeof acc.at(-1) === "string" ? (acc[acc.length - 1] += p, acc) : (acc.push(p), acc)), []);
}

/** « 2 adresses e-mail, 1 IBAN » */
export function summarize(findings) {
  const n = {};
  for (const f of findings) n[f.type] = (n[f.type] ?? 0) + 1;
  return Object.keys(TYPES)
    .filter((t) => n[t])
    .map((t) => `${n[t]} ${n[t] > 1 ? TYPES[t].many : TYPES[t].one}`)
    .join(", ");
}

export function isLocalProvider(provider) {
  try {
    return isLocalHost(new URL(provider?.baseUrl ?? "").hostname);
  } catch {
    return false;
  }
}
