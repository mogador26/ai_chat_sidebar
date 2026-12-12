// Lecture locale de fichiers en texte, partagée par l'import de la base documentaire (paramètres), l'import d'un
// dossier (feature 026) et les fichiers joints dans le chat (feature 024). Aucun envoi réseau.
import { extractDocument, isExtractable, LEGACY_EXT } from "./docextract.js";

export const MAX_FILE = 20 * 1024 * 1024;
export const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|jsonl|ndjson|html?|xml|log|ya?ml|js|mjs|ts|py|java|c|h|cpp|go|rs|sh|sql|rst|tex|ini|toml|css)$/i;
export const BINARY_EXT = /\.(doc|xls|ppt|rtf|png|jpe?g|gif|webp|zip|gz|7z|rar|exe|bin|mp[34]|mov)$/i;
/** Formats lus (attribut accept des sélecteurs de fichiers). */
export const READABLE_ACCEPT = ".pdf,.docx,.odt,.pptx,.odp,.xlsx,.ods,.epub,.txt,.md,.markdown,.csv,.tsv,.json,.jsonl,.ndjson,.html,.htm,.xml,.log,.yaml,.yml,.js,.ts,.py,.java,.c,.cpp,.go,.rs,.sh,.sql,.rst,.tex,text/*";

export const isReadable = (name) => isExtractable(name) || TEXT_EXT.test(name);

// pdf.js (vendor/pdfjs, copie conforme) n'est chargé qu'au premier PDF lu.
let pdfjsPromise = null;
export const loadPdfjs = () =>
  (pdfjsPromise ??= (globalThis.__AICHAT_LOAD_PDFJS__?.() ??
    import("../vendor/pdfjs/pdf.min.mjs").then((m) => {
      m.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;
      return m;
    })).catch((e) => {
    pdfjsPromise = null;
    throw e;
  }));

export function htmlToText(html) {
  const doc = new DOMParser().parseFromString(html, "text/html"); // document inerte : aucun script exécuté
  doc.querySelectorAll("script,style,noscript,template").forEach((n) => n.remove());
  doc.querySelectorAll("p,div,li,tr,h1,h2,h3,h4,h5,h6,br,section,article,pre,blockquote").forEach((n) => n.after(doc.createTextNode("\n")));
  return (doc.body?.textContent ?? "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n");
}

export const LEGACY_MESSAGE = "format non pris en charge : enregistrez-le en .docx, .odt, .pptx, .xlsx, .ods ou PDF (les anciens formats .doc / .ppt / .xls ne sont pas lus).";

/** Texte d'un fichier (ou pseudo-fichier { name, size, text(), arrayBuffer() }) → { text, note }. */
export async function readFileText(file, { onProgress } = {}) {
  if (file.size > MAX_FILE) throw new Error("fichier trop volumineux (max. 20 Mo).");
  if (isExtractable(file.name)) {
    const bytes = new Uint8Array(file.buffer ?? (await file.arrayBuffer()));
    return extractDocument({ name: file.name, bytes }, { loadPdfjs, onProgress });
  }
  if (LEGACY_EXT.test(file.name)) throw new Error(LEGACY_MESSAGE);
  if (BINARY_EXT.test(file.name)) throw new Error("format non supporté (convertissez-le en texte, Markdown ou HTML).");
  let text = file.content ?? (await file.text());
  if (text.includes("\u0000")) throw new Error("fichier binaire non supporté.");
  if (/\.html?$/i.test(file.name)) text = htmlToText(text);
  return { text, note: "" };
}

// ---- Import d'un dossier (feature 026) ----
export const MAX_FOLDER_FILES = 2000;
export const MAX_FOLDER_BYTES = 500 * 1024 * 1024;
const IGNORED_DIR = /(^|\/)(\.[^/]*|node_modules|__pycache__|__MACOSX)(\/|$)/;

/**
 * Fichiers d'un dossier choisi (input webkitdirectory) : garde les formats lus, écarte cachés, node_modules, .git…
 * Chaque fichier est présenté sous son chemin relatif (sans le dossier racine).
 */
export function selectFolderFiles(files) {
  const kept = [];
  let skipped = 0;
  let bytes = 0;
  for (const f of files) {
    const rel = String(f.webkitRelativePath || f.name);
    const path = rel.includes("/") ? rel.slice(rel.indexOf("/") + 1) : rel;
    const base = path.split("/").pop();
    if (IGNORED_DIR.test(path) || base.startsWith(".") || !isReadable(base)) {
      skipped++;
      continue;
    }
    bytes += f.size ?? 0;
    kept.push({ name: path, size: f.size, text: () => f.text(), arrayBuffer: () => f.arrayBuffer() });
  }
  const error =
    kept.length > MAX_FOLDER_FILES
      ? `trop de fichiers (${kept.length}, maximum ${MAX_FOLDER_FILES}) : choisissez un sous-dossier.`
      : bytes > MAX_FOLDER_BYTES
        ? `dossier trop volumineux (${Math.round(bytes / 1048576)} Mo, maximum 500 Mo) : choisissez un sous-dossier.`
        : null;
  return { files: error ? [] : kept, skipped, error };
}
