// Chiffrement des clés API (AES-256-GCM, Web Crypto).
//
// Deux modes :
//  - "local" (défaut) : clé AES générée par le navigateur, NON EXTRACTIBLE, conservée dans IndexedDB. Aucune page ni
//    script ne peut lire ses octets ; les clés API n'apparaissent jamais en clair dans storage.local, les exports ou les
//    sauvegardes de ce stockage. Limite : quelqu'un qui copie tout le profil Firefox copie aussi la clé.
//  - "password" : clé dérivée d'un mot de passe principal (PBKDF2-SHA-256, 600 000 itérations, sel aléatoire). Elle
//    n'est jamais enregistrée sur disque : après déverrouillage, elle reste dans storage.session (mémoire, effacée à la
//    fermeture du navigateur). Sans le mot de passe, les clés API sont illisibles, même avec une copie du profil.
//
// Format d'une valeur chiffrée : "enc:v1:<iv base64>:<texte chiffré base64>".

const api = globalThis.browser ?? globalThis.chrome;
const subtle = globalThis.crypto?.subtle;

export const PREFIX = "enc:v1:";
export const PBKDF2_ITERATIONS = 600_000;
const CHECK_TEXT = "ai-chat-vault-ok";

export class VaultLockedError extends Error {
  constructor() {
    super("Données chiffrées verrouillées (clés API, conversations, base documentaire) : saisissez le mot de passe principal pour les déverrouiller.");
    this.name = "VaultLockedError";
  }
}

export const isEncrypted = (v) => typeof v === "string" && v.startsWith(PREFIX);

function b64(u8) {
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// ---- Stockage de session (clé dérivée du mot de passe) -------------------------------------------

function memoryArea() {
  const m = new Map();
  return {
    async get(k) {
      return m.has(k) ? { [k]: m.get(k) } : {};
    },
    async set(o) {
      for (const [k, v] of Object.entries(o)) m.set(k, v);
    },
    async remove(k) {
      m.delete(k);
    },
  };
}
const session = api?.storage?.session ?? memoryArea();

// ---- Clé locale non extractible (IndexedDB) ------------------------------------------------------

let memoryLocalKey = null; // repli si IndexedDB est indisponible (tests)

function idbRequest(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function openDb() {
  const req = indexedDB.open("ai-chat-vault", 1);
  req.onupgradeneeded = () => req.result.createObjectStore("keys");
  return idbRequest(req);
}

let localKeyPromise = null;
export function localKey() {
  if (!localKeyPromise) {
    localKeyPromise = (async () => {
      if (typeof indexedDB === "undefined") {
        memoryLocalKey ??= await subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
        return memoryLocalKey;
      }
      const db = await openDb();
      try {
        const existing = await idbRequest(db.transaction("keys").objectStore("keys").get("local"));
        if (existing) return existing;
        const key = await subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
        const tx = db.transaction("keys", "readwrite");
        tx.objectStore("keys").put(key, "local");
        await new Promise((res, rej) => ((tx.oncomplete = res), (tx.onerror = () => rej(tx.error))));
        return key;
      } finally {
        db.close();
      }
    })().catch((e) => {
      localKeyPromise = null;
      throw e;
    });
  }
  return localKeyPromise;
}

// ---- Chiffrement -----------------------------------------------------------------------------------

export async function encryptWith(key, plain) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(String(plain))));
  return `${PREFIX}${b64(iv)}:${b64(ct)}`;
}

export async function decryptWith(key, value) {
  const [ivS, ctS] = String(value).slice(PREFIX.length).split(":");
  const pt = await subtle.decrypt({ name: "AES-GCM", iv: unb64(ivS) }, key, unb64(ctS));
  return new TextDecoder().decode(pt);
}

async function deriveRaw(password, salt, iterations) {
  const base = await subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, base, 256));
}

const importRaw = (raw) => subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);

/**
 * Clé de chiffrement courante pour les métadonnées du coffre `meta` ({ mode, salt, iterations, check }).
 * @returns {Promise<CryptoKey|null>} null si le mode « mot de passe » est verrouillé.
 */
export async function keyFor(meta) {
  if (meta?.mode !== "password") return localKey();
  const r = await session.get("vaultKey");
  return r.vaultKey ? importRaw(unb64(r.vaultKey)) : null;
}

/** Prépare un mot de passe principal : nouvelles métadonnées et clé (déjà mise en session). */
export async function createPasswordVault(password) {
  if (String(password).length < 8) throw new Error("Le mot de passe principal doit contenir au moins 8 caractères.");
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const raw = await deriveRaw(password, salt, PBKDF2_ITERATIONS);
  const key = await importRaw(raw);
  const meta = { mode: "password", salt: b64(salt), iterations: PBKDF2_ITERATIONS, check: await encryptWith(key, CHECK_TEXT) };
  return { meta, key, raw };
}

export const rememberSessionKey = (raw) => session.set({ vaultKey: b64(raw) });

/** Vérifie le mot de passe et garde la clé en session. @returns {Promise<boolean>} */
export async function unlock(password, meta) {
  if (meta?.mode !== "password") return true;
  const raw = await deriveRaw(password, unb64(meta.salt), meta.iterations || PBKDF2_ITERATIONS);
  try {
    if ((await decryptWith(await importRaw(raw), meta.check)) !== CHECK_TEXT) return false;
  } catch {
    return false;
  }
  await rememberSessionKey(raw);
  return true;
}

export const lock = () => session.remove("vaultKey");

/** Masque une clé pour l'affichage : « sk-p…a1b2 ». */
export function maskSecret(s) {
  const v = String(s ?? "");
  if (!v) return "";
  if (v.length <= 8) return "•".repeat(v.length);
  return `${v.slice(0, 4)}…${v.slice(-4)}`;
}
