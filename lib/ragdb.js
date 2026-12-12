// Base RAG locale dans IndexedDB : collections -> documents -> chunks (+ embeddings optionnels).
// Recherche hybride : BM25 (toujours) + similarité vectorielle (si la collection a des embeddings),
// fusionnées par RRF.
import { uid } from "./util.js";
import { chunkText, BM25, topKByVector, rrf } from "./rag.js";
import * as vault from "./vault.js";
import { getVaultMeta } from "./storage.js";

const DB_NAME = "ai-chat-rag";
const DB_VERSION = 1;
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore("collections", { keyPath: "id" });
      const docs = db.createObjectStore("documents", { keyPath: "id" });
      docs.createIndex("collectionId", "collectionId");
      const chunks = db.createObjectStore("chunks", { keyPath: "id" });
      chunks.createIndex("collectionId", "collectionId");
      chunks.createIndex("docId", "docId");
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => {
      dbPromise = null;
      reject(r.error);
    };
  });
  return dbPromise;
}

const reqP = (r) =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

async function tx(stores, mode, fn) {
  const db = await openDb();
  const t = db.transaction(stores, mode);
  const done = new Promise((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error("Transaction annulée"));
  });
  done.catch(() => {}); // évite un "unhandled rejection" si on quitte avant d'attendre `done`
  let out;
  try {
    out = await fn(t);
  } catch (e) {
    try {
      t.abort(); // pas d'écriture partielle
    } catch {
      /* déjà terminée */
    }
    throw e;
  }
  await done;
  return out;
}

// Cache mémoire des chunks + index BM25 par collection (invalidé par updatedAt).
const cache = new Map();
const invalidate = (id) => cache.delete(id);

// ---- Chiffrement au repos (feature 031) ----------------------------------------------------------
// Noms, adresses et textes des documents et extraits sont chiffrés avec la clé du coffre (lib/vault.js). Restent en
// clair : identifiants, numéros de page, tailles, dates, embeddings (vecteurs) et noms de collections (limite documentée).
// Le chiffrement est fait hors des transactions IndexedDB (une attente hors base les terminerait).

const DOC_FIELDS = ["name", "url"];
const CHUNK_FIELDS = ["text", "docName", "docUrl"];
const currentKey = async () => vault.keyFor(await getVaultMeta());

async function seal(rec, fields, key) {
  const o = { ...rec };
  for (const f of fields) {
    if (typeof o[f] !== "string" || !o[f] || vault.isEncrypted(o[f])) continue;
    if (!key) throw new vault.VaultLockedError();
    o[f] = await vault.encryptWith(key, o[f]);
  }
  return o;
}

/** Enregistrement en clair ; `unreadable: true` si un champ ne peut être déchiffré ; VaultLockedError sans la clé. */
async function open(rec, fields, key) {
  if (!fields.some((f) => vault.isEncrypted(rec[f]))) return rec;
  if (!key) throw new vault.VaultLockedError();
  const o = { ...rec };
  for (const f of fields) {
    if (!vault.isEncrypted(o[f])) continue;
    try {
      o[f] = await vault.decryptWith(key, o[f]);
    } catch {
      o[f] = "";
      o.unreadable = true;
    }
  }
  return o;
}
const openAll = (list, fields, key) => Promise.all(list.map((r) => open(r, fields, key)));

/**
 * Ré-chiffre toute la base de `oldKey` vers `key` (changement de mot de passe principal) ou chiffre les champs encore
 * en clair (`oldKey === key`, migration). Les documents illisibles (clé perdue) sont supprimés. Une seule écriture.
 * @returns {Promise<{changed:number, dropped:number}>}
 */
export async function reencryptAll(oldKey, key) {
  const { docs, chunks } = await tx(["documents", "chunks"], "readonly", async (t) => ({
    docs: await reqP(t.objectStore("documents").getAll()),
    chunks: await reqP(t.objectStore("chunks").getAll()),
  }));
  const same = oldKey === key;
  const lost = new Set();
  const convert = async (rec, fields, docId) => {
    let changed = false;
    const o = { ...rec };
    for (const f of fields) {
      const v = o[f];
      if (typeof v !== "string" || !v) continue;
      if (vault.isEncrypted(v)) {
        if (same) continue;
        try {
          if (!oldKey) throw new vault.VaultLockedError();
          o[f] = await vault.encryptWith(key, await vault.decryptWith(oldKey, v));
        } catch {
          lost.add(docId);
          return null;
        }
      } else o[f] = await vault.encryptWith(key, v);
      changed = true;
    }
    return changed ? o : null;
  };
  const puts = { documents: [], chunks: [] };
  for (const d of docs) {
    const o = await convert(d, DOC_FIELDS, d.id);
    if (o) puts.documents.push(o);
  }
  for (const c of chunks) {
    const o = await convert(c, CHUNK_FIELDS, c.docId);
    if (o) puts.chunks.push(o);
  }
  if (!puts.documents.length && !puts.chunks.length && !lost.size) return { changed: 0, dropped: 0 };
  await tx(["collections", "documents", "chunks"], "readwrite", async (t) => {
    for (const d of puts.documents) if (!lost.has(d.id)) await reqP(t.objectStore("documents").put(d));
    for (const c of puts.chunks) if (!lost.has(c.docId)) await reqP(t.objectStore("chunks").put(c));
    const cs = t.objectStore("collections");
    for (const id of lost) {
      const d = docs.find((x) => x.id === id);
      if (!d) continue;
      await deleteByIndex(t.objectStore("chunks"), "docId", id);
      await reqP(t.objectStore("documents").delete(id));
      const c = await reqP(cs.get(d.collectionId));
      if (c) {
        c.docCount = Math.max(0, c.docCount - 1);
        c.chunkCount = Math.max(0, c.chunkCount - d.chunkCount);
        c.updatedAt = Date.now();
        await reqP(cs.put(c));
      }
    }
  });
  cache.clear();
  return { changed: puts.documents.length + puts.chunks.length, dropped: lost.size };
}

// ---- Collections ----------------------------------------------------------------

export async function listCollections() {
  const all = await tx(["collections"], "readonly", (t) => reqP(t.objectStore("collections").getAll()));
  return all.sort((a, b) => a.name.localeCompare(b.name));
}

export async function getCollection(id) {
  return tx(["collections"], "readonly", (t) => reqP(t.objectStore("collections").get(id)));
}

/** @param {{providerId:string, model:string}|null} embedding configuration d'embeddings (null = BM25 seul) */
export async function createCollection(name, embedding = null) {
  const now = Date.now();
  const c = {
    id: uid("col_"),
    name: String(name).trim() || "Sans titre",
    createdAt: now,
    updatedAt: now,
    embedding: embedding?.providerId && embedding?.model ? { providerId: embedding.providerId, model: embedding.model, dim: 0 } : null,
    docCount: 0,
    chunkCount: 0,
  };
  await tx(["collections"], "readwrite", (t) => reqP(t.objectStore("collections").put(c)));
  return c;
}

export async function renameCollection(id, name) {
  await tx(["collections"], "readwrite", async (t) => {
    const s = t.objectStore("collections");
    const c = await reqP(s.get(id));
    if (c) {
      c.name = String(name).trim() || c.name;
      c.updatedAt = Date.now();
      await reqP(s.put(c));
    }
  });
  invalidate(id);
}

async function deleteByIndex(store, indexName, value) {
  const keys = await reqP(store.index(indexName).getAllKeys(value));
  for (const k of keys) await reqP(store.delete(k));
}

export async function deleteCollection(id) {
  await tx(["collections", "documents", "chunks"], "readwrite", async (t) => {
    await deleteByIndex(t.objectStore("chunks"), "collectionId", id);
    await deleteByIndex(t.objectStore("documents"), "collectionId", id);
    await reqP(t.objectStore("collections").delete(id));
  });
  invalidate(id);
}

// ---- Documents --------------------------------------------------------------------

export async function listDocuments(collectionId) {
  const docs = await tx(["documents"], "readonly", (t) =>
    reqP(t.objectStore("documents").index("collectionId").getAll(collectionId))
  );
  return (await openAll(docs, DOC_FIELDS, await currentKey())).sort((a, b) => b.addedAt - a.addedAt);
}

/**
 * Ajoute un document : découpage, embeddings éventuels, écriture atomique.
 * @param {string} collectionId
 * @param {{name:string, text:string}} doc
 * @param {{chunkSize?:number, overlap?:number, embedder?:(texts:string[])=>Promise<Float32Array[]>,
 *          batchSize?:number, onProgress?:(done:number,total:number)=>void}} [opts]
 */
// Marqueur de page inséré par l'extraction des PDF (« [p. 12] ») : sert à attribuer une page à chaque extrait.
const PAGE_MARK = /\[p\. (\d+)\]/g;

/** Page de début de chaque extrait (null si le document n'a pas de pages). */
export function pagesOf(pieces) {
  let carry = null;
  return pieces.map((t) => {
    const marks = [...t.matchAll(PAGE_MARK)].map((m) => +m[1]);
    const first = t.trimStart().startsWith("[p. ") && marks.length ? marks[0] : carry ?? (marks.length ? Math.max(1, marks[0] - 1) : null);
    if (marks.length) carry = marks.at(-1);
    return first;
  });
}

/**
 * @param {{name:string, text:string, url?:string}} doc  url : adresse d'origine (page capturée, lien) — citations
 * @param {object} opts  replaceUrl : supprime d'abord les documents de la collection ayant la même `url`
 */
export async function addDocument(collectionId, doc, opts = {}) {
  const { chunkSize = 1000, overlap = 150, embedder = null, batchSize = 32, onProgress, replaceUrl = false } = opts;
  const col = await getCollection(collectionId);
  if (!col) throw new Error("Collection introuvable.");
  const pieces = chunkText(doc.text, { size: chunkSize, overlap });
  if (!pieces.length) throw new Error(`« ${doc.name} » ne contient aucun texte exploitable.`);
  const pages = pagesOf(pieces);
  const url = /^https?:\/\//i.test(doc.url ?? "") ? doc.url : null;
  if (replaceUrl && url) {
    // Recapture de la même adresse : remplace la version précédente de même origine (page ou extrait).
    for (const d of await listDocuments(collectionId)) if (d.url === url && (d.source ?? null) === (doc.source ?? null)) await deleteDocument(d.id);
  }

  let vecs = null;
  if (col.embedding && embedder) {
    vecs = [];
    for (let i = 0; i < pieces.length; i += batchSize) {
      const part = await embedder(pieces.slice(i, i + batchSize));
      vecs.push(...part);
      onProgress?.(Math.min(i + batchSize, pieces.length), pieces.length);
    }
  } else {
    onProgress?.(pieces.length, pieces.length);
  }

  const docId = uid("doc_");
  const now = Date.now();
  const key = await currentKey();
  const docRec = await seal(
    {
      id: docId,
      collectionId,
      name: doc.name,
      url,
      source: doc.source ?? null, // "page" / "selection" (capture depuis le navigateur), null (fichier importé)
      size: doc.text.length,
      chunkCount: pieces.length,
      embedded: !!vecs,
      addedAt: now,
    },
    DOC_FIELDS,
    key
  );
  const chunkRecs = [];
  for (let i = 0; i < pieces.length; i++) {
    chunkRecs.push(await seal({ id: `${docId}:${i}`, collectionId, docId, docName: doc.name, docUrl: url, page: pages[i], idx: i, text: pieces[i], vec: vecs ? vecs[i] : null }, CHUNK_FIELDS, key));
  }
  await tx(["collections", "documents", "chunks"], "readwrite", async (t) => {
    const cs = t.objectStore("collections");
    const fresh = await reqP(cs.get(collectionId));
    if (!fresh) throw new Error("Collection supprimée pendant l'import.");
    await reqP(t.objectStore("documents").put(docRec));
    const chunks = t.objectStore("chunks");
    for (const c of chunkRecs) await reqP(chunks.put(c));
    fresh.docCount += 1;
    fresh.chunkCount += pieces.length;
    fresh.updatedAt = now;
    if (vecs && fresh.embedding && !fresh.embedding.dim) fresh.embedding.dim = vecs[0].length;
    await reqP(cs.put(fresh));
  });
  invalidate(collectionId);
  return docId;
}

export async function deleteDocument(docId) {
  let collectionId = null;
  await tx(["collections", "documents", "chunks"], "readwrite", async (t) => {
    const docs = t.objectStore("documents");
    const d = await reqP(docs.get(docId));
    if (!d) return;
    collectionId = d.collectionId;
    await deleteByIndex(t.objectStore("chunks"), "docId", docId);
    await reqP(docs.delete(docId));
    const cs = t.objectStore("collections");
    const c = await reqP(cs.get(collectionId));
    if (c) {
      c.docCount = Math.max(0, c.docCount - 1);
      c.chunkCount = Math.max(0, c.chunkCount - d.chunkCount);
      c.updatedAt = Date.now();
      await reqP(cs.put(c));
    }
  });
  if (collectionId) invalidate(collectionId);
}

/** Recalcule les embeddings de tous les chunks avec une nouvelle configuration. */
export async function reindexEmbeddings(collectionId, embedding, embedder, { batchSize = 32, onProgress } = {}) {
  const chunks = await tx(["chunks"], "readonly", (t) =>
    reqP(t.objectStore("chunks").index("collectionId").getAll(collectionId))
  );
  const texts = (await openAll(chunks, CHUNK_FIELDS, await currentKey())).map((c) => c.text);
  const vecs = [];
  for (let i = 0; i < chunks.length; i += batchSize) {
    vecs.push(...(await embedder(texts.slice(i, i + batchSize))));
    onProgress?.(Math.min(i + batchSize, chunks.length), chunks.length);
  }
  await tx(["collections", "documents", "chunks"], "readwrite", async (t) => {
    const store = t.objectStore("chunks");
    for (let i = 0; i < chunks.length; i++) await reqP(store.put({ ...chunks[i], vec: vecs[i] }));
    const docs = t.objectStore("documents");
    for (const d of await reqP(docs.index("collectionId").getAll(collectionId))) {
      d.embedded = true;
      await reqP(docs.put(d));
    }
    const cs = t.objectStore("collections");
    const c = await reqP(cs.get(collectionId));
    c.embedding = { providerId: embedding.providerId, model: embedding.model, dim: vecs[0]?.length ?? 0 };
    c.updatedAt = Date.now();
    await reqP(cs.put(c));
  });
  invalidate(collectionId);
}

// ---- Recherche --------------------------------------------------------------------

async function loadIndex(col) {
  const key = await currentKey();
  const hit = cache.get(col.id);
  if (hit && hit.stamp === col.updatedAt) {
    if (hit.sealed && !key) throw new vault.VaultLockedError(); // coffre reverrouillé : plus de lecture
    return hit;
  }
  const stored = await tx(["chunks"], "readonly", (t) =>
    reqP(t.objectStore("chunks").index("collectionId").getAll(col.id))
  );
  const sealed = stored.some((c) => vault.isEncrypted(c.text));
  const chunks = (await openAll(stored, CHUNK_FIELDS, key)).filter((c) => !c.unreadable);
  const entry = {
    sealed,
    stamp: col.updatedAt,
    chunks,
    byId: new Map(chunks.map((c) => [c.id, c])),
    bm25: new BM25(chunks.map((c) => ({ id: c.id, text: c.text }))),
  };
  cache.set(col.id, entry);
  return entry;
}

/**
 * Recherche hybride dans une ou plusieurs collections.
 * @param {{collectionIds:string[], query:string, topK?:number,
 *          getEmbedder?:(cfg:{providerId:string,model:string})=>Promise<((texts:string[])=>Promise<Float32Array[]>)|null>}} p
 * @returns {Promise<{results:Array, warnings:string[]}>}
 */
export async function search({ collectionIds, query, topK = 5, getEmbedder, docIds = null }) {
  const warnings = [];
  const merged = [];
  // Limitation à certains documents (feature 027) : candidats filtrés avant le classement final
  const allow = Array.isArray(docIds) && docIds.length ? new Set(docIds) : null;
  for (const id of collectionIds) {
    const col = await getCollection(id);
    if (!col || !col.chunkCount) continue;
    const idx = await loadIndex(col);
    const keep = (list) => (allow ? list.filter((f) => allow.has(idx.byId.get(f.id)?.docId)) : list);
    if (allow && !idx.chunks.some((c) => allow.has(c.docId))) continue;
    const lists = [keep(idx.bm25.search(query, allow ? idx.chunks.length : topK * 4))];
    let mode = "bm25";
    if (col.embedding && getEmbedder) {
      try {
        const embedder = await getEmbedder(col.embedding);
        if (!embedder) throw new Error("fournisseur d'embeddings introuvable");
        const [qvec] = await embedder([query]);
        lists.push(topKByVector(qvec, idx.chunks.filter((c) => !allow || allow.has(c.docId)).map((c) => ({ id: c.id, vec: c.vec })), topK * 4));
        mode = "hybride";
      } catch (e) {
        warnings.push(`Embeddings indisponibles pour « ${col.name} » (${e.message}) : recherche lexicale uniquement.`);
      }
    }
    const fused = lists.length > 1 ? rrf(lists) : lists[0];
    // Les scores BM25 et RRF ne sont pas comparables entre collections : on classe par score relatif
    // (1 = meilleur résultat de la collection), ce qui revient à entrelacer les collections.
    const top = fused[0]?.score || 1;
    for (const f of fused.slice(0, topK)) {
      const c = idx.byId.get(f.id);
      if (c) {
        merged.push({
          collectionId: col.id,
          collectionName: col.name,
          docId: c.docId,
          docName: c.docName,
          docUrl: c.docUrl ?? null,
          page: c.page ?? null,
          idx: c.idx,
          text: c.text,
          score: f.score / top,
          rawScore: f.score,
          mode,
        });
      }
    }
  }
  merged.sort((a, b) => b.score - a.score);
  return { results: merged.slice(0, topK), warnings };
}

// ---- Sauvegarde / restauration (feature 019) ---------------------------------------------------------------

const vecToB64 = (v) => {
  if (!v) return null;
  const u = new Uint8Array(Float32Array.from(v).buffer);
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};
const b64ToVec = (s) => (s ? new Float32Array(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer) : null);

/** Collection complète (documents, extraits, embeddings encodés) pour une sauvegarde. */
export async function exportCollection(id) {
  const dump = await tx(["collections", "documents", "chunks"], "readonly", async (t) => {
    const collection = await reqP(t.objectStore("collections").get(id));
    if (!collection) return null;
    const documents = await reqP(t.objectStore("documents").index("collectionId").getAll(id));
    const chunks = await reqP(t.objectStore("chunks").index("collectionId").getAll(id));
    return { collection, documents, chunks };
  });
  if (!dump) return null;
  // Contenu en clair dans l'export : la sauvegarde est elle-même chiffrée par sa phrase de passe (feature 019)
  const key = await currentKey();
  return {
    collection: dump.collection,
    documents: await openAll(dump.documents, DOC_FIELDS, key),
    chunks: (await openAll(dump.chunks, CHUNK_FIELDS, key)).map((c) => ({ ...c, vec: vecToB64(c.vec) })),
  };
}

/** Restaure une collection (remplace celle de même identifiant), en une transaction. */
export async function importCollection(dump) {
  const c = dump?.collection;
  if (!c?.id || !Array.isArray(dump.documents) || !Array.isArray(dump.chunks)) throw new Error("collection de sauvegarde invalide");
  const key = await currentKey();
  const documents = await Promise.all(dump.documents.map((d) => seal(d, DOC_FIELDS, key)));
  const chunks = await Promise.all(dump.chunks.map((ch) => seal(ch, CHUNK_FIELDS, key)));
  await tx(["collections", "documents", "chunks"], "readwrite", async (t) => {
    await deleteByIndex(t.objectStore("chunks"), "collectionId", c.id);
    await deleteByIndex(t.objectStore("documents"), "collectionId", c.id);
    await reqP(t.objectStore("collections").put({ ...c, updatedAt: Date.now() }));
    for (const d of documents) await reqP(t.objectStore("documents").put({ ...d, collectionId: c.id }));
    for (const ch of chunks) await reqP(t.objectStore("chunks").put({ ...ch, collectionId: c.id, vec: b64ToVec(ch.vec) }));
  });
  invalidate(c.id);
}

// ---- Source précise (feature 027) -------------------------------------------------------------------------

/** Document et ses extraits dans l'ordre (texte reconstitué sans les chevauchements), ou null s'il a été supprimé. */
export async function documentChunks(docId) {
  const r = await tx(["documents", "chunks"], "readonly", async (t) => {
    const doc = await reqP(t.objectStore("documents").get(docId));
    if (!doc) return null;
    const chunks = (await reqP(t.objectStore("chunks").index("docId").getAll(docId))).sort((a, b) => a.idx - b.idx);
    return { doc, chunks };
  });
  if (!r) return null;
  const key = await currentKey();
  return { doc: await open(r.doc, DOC_FIELDS, key), chunks: (await openAll(r.chunks, CHUNK_FIELDS, key)).map((c) => ({ idx: c.idx, page: c.page ?? null, text: c.text })) };
}
