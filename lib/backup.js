// Feature 019 : sauvegarde complète chiffrée (configuration avec clés, prompts et assistants, conversations,
// collections documentaires, bilan énergie) dans un fichier « .aichat-backup ».
//
// Format : "AICHATBK1\n" + en-tête JSON (une ligne) + "\n" + contenu chiffré.
//   contenu = AES-256-GCM( gzip( JSON ) ), clé = PBKDF2-SHA-256(phrase de passe, sel aléatoire, 600 000 itérations).
//   L'en-tête (sel, IV, paramètres, date) est authentifié comme « données associées » : toute modification est détectée.
// Aucun envoi réseau : le fichier est produit et lu dans la page.

export const MAGIC = "AICHATBK1";
export const ITERATIONS = 600_000;
export const MIN_PASSPHRASE = 12;
const subtle = globalThis.crypto?.subtle;

export class BackupError extends Error {
  constructor(message) {
    super(message);
    this.name = "BackupError";
  }
}

const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

async function deriveKey(passphrase, salt, iterations) {
  const base = await subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** @returns {Promise<Uint8Array>} le fichier de sauvegarde */
export async function encryptBackup(payload, passphrase) {
  if (String(passphrase ?? "").length < MIN_PASSPHRASE) throw new BackupError(`Phrase de passe trop courte : ${MIN_PASSPHRASE} caractères au moins.`);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const header = JSON.stringify({ kdf: "PBKDF2-SHA256", iterations: ITERATIONS, salt: b64(salt), iv: b64(iv), cipher: "AES-256-GCM", compression: "gzip", created: new Date().toISOString() });
  const key = await deriveKey(passphrase, salt, ITERATIONS);
  const zipped = await pipe(new TextEncoder().encode(JSON.stringify(payload)), new CompressionStream("gzip"));
  const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(header) }, key, zipped));
  const head = new TextEncoder().encode(`${MAGIC}\n${header}\n`);
  const out = new Uint8Array(head.length + ct.length);
  out.set(head);
  out.set(ct, head.length);
  return out;
}

export async function decryptBackup(bytes, passphrase) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const nl1 = u.indexOf(10);
  const magic = nl1 > 0 ? new TextDecoder().decode(u.slice(0, nl1)) : "";
  if (!magic.startsWith("AICHATBK")) throw new BackupError("Ce fichier n'est pas une sauvegarde AI Chat Sidebar.");
  if (magic !== MAGIC) throw new BackupError(`Sauvegarde d'une version non prise en charge (${magic}) : mettez l'extension à jour.`);
  const nl2 = u.indexOf(10, nl1 + 1);
  if (nl2 < 0) throw new BackupError("Sauvegarde incomplète.");
  const headerText = new TextDecoder().decode(u.slice(nl1 + 1, nl2));
  let h;
  try {
    h = JSON.parse(headerText);
  } catch {
    throw new BackupError("Sauvegarde altérée (en-tête illisible).");
  }
  if (h.kdf !== "PBKDF2-SHA256" || !(h.iterations >= 100_000 && h.iterations <= 5_000_000)) throw new BackupError("Paramètres de chiffrement non pris en charge.");
  let plain;
  try {
    const key = await deriveKey(String(passphrase ?? ""), unb64(h.salt), h.iterations);
    plain = await subtle.decrypt({ name: "AES-GCM", iv: unb64(h.iv), additionalData: new TextEncoder().encode(headerText) }, key, u.slice(nl2 + 1));
  } catch {
    throw new BackupError("Impossible de déchiffrer : phrase de passe incorrecte ou fichier altéré.");
  }
  const json = new TextDecoder().decode(await pipe(new Uint8Array(plain), new DecompressionStream("gzip")));
  const payload = JSON.parse(json);
  if (payload?.format !== "ai-chat-sidebar-backup" || payload.version !== 1) throw new BackupError("Contenu de sauvegarde non reconnu.");
  return payload;
}

/** Résumé affiché avant la restauration. */
export function describeBackup(p) {
  const c = p?.contents ?? {};
  return {
    createdAt: p?.createdAt ?? null,
    providers: c.config?.providers?.length ?? 0,
    mcpServers: c.config?.mcpServers?.length ?? 0,
    remoteRag: c.config?.remoteRag?.length ?? 0,
    conversations: c.conversations?.length ?? 0,
    collections: c.rag?.length ?? 0,
    documents: (c.rag ?? []).reduce((n, d) => n + (d.documents?.length ?? 0), 0),
    energyDays: Object.keys(c.energyLog?.days ?? {}).length,
    prompts: !!c.prompts,
  };
}
