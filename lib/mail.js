// Envoi d'une réponse par e-mail via la messagerie de l'utilisateur (lien mailto:, RFC 6068).
// L'extension n'envoie rien elle-même : elle ouvre la messagerie avec un brouillon pré-rempli, l'utilisateur vérifie
// et clique sur « Envoyer ». Aucun identifiant de messagerie n'est nécessaire.

// Au-delà, certaines messageries (Outlook notamment) tronquent ou refusent le lien.
export const MAILTO_SAFE_LENGTH = 2000;

const ADDRESS = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

/** Découpe une liste d'adresses (virgule, point-virgule, espace) et signale les invalides. */
export function parseAddresses(text) {
  const list = String(text ?? "")
    .split(/[,;\s]+/)
    .map((a) => a.trim())
    .filter(Boolean);
  return { valid: list.filter((a) => ADDRESS.test(a)), invalid: list.filter((a) => !ADDRESS.test(a)) };
}

// Encodage RFC 6068 : tout sauf les caractères non réservés, sauts de ligne en CRLF.
const enc = (s) => encodeURIComponent(String(s).replace(/\r?\n/g, "\r\n"));

/** Construit le lien mailto: ; les adresses sont validées (pas d'injection d'en-têtes). */
export function buildMailto({ to = [], cc = [], subject = "", body = "" }) {
  for (const a of [...to, ...cc]) if (!ADDRESS.test(a)) throw new Error(`Adresse invalide : ${a}`);
  const params = [];
  if (cc.length) params.push(`cc=${cc.map(encodeURIComponent).join(",")}`);
  if (subject) params.push(`subject=${enc(subject.replace(/[\r\n]+/g, " "))}`);
  if (body) params.push(`body=${enc(body)}`);
  return `mailto:${to.map(encodeURIComponent).join(",")}${params.length ? `?${params.join("&")}` : ""}`;
}

/** Objet proposé : la question (ou à défaut le début de la réponse), sur une ligne. */
export function suggestSubject(question, answer) {
  const src = String(question || answer || "").replace(/[#*_`>\[\]]/g, "").replace(/\s+/g, " ").trim();
  return src.length > 78 ? `${src.slice(0, 77).trimEnd()}…` : src;
}

/** Corps du message : la réponse, précédée de la question si demandé. */
export function composeBody({ question, answer, includeQuestion }) {
  const a = String(answer ?? "").trim();
  return includeQuestion && question ? `Question :\n${String(question).trim()}\n\nRéponse :\n${a}` : a;
}
