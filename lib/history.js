// Feature 015 : recherche plein texte dans l'historique et export (Markdown, JSON). Tout est local.
import { slug } from "./util.js";

export const fold = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae");

/** Texte cherchable d'un message (question affichée, réponse ; pas les résultats d'outils). */
const searchable = (m) => (m.role === "user" ? (m.display ?? m.content) : m.role === "assistant" ? m.content : "") || "";

function snippetAround(text, idx, len) {
  const start = Math.max(0, idx - 60);
  const end = Math.min(text.length, idx + len + 80);
  return (start > 0 ? "…" : "") + text.slice(start, end).replace(/\s+/g, " ").trim() + (end < text.length ? "…" : "");
}

/** Conversations dont le titre ou un message contient TOUS les mots (sans accents ni casse). */
export function searchConversations(convs, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return convs.map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt, snippet: "" }));
  const out = [];
  for (const c of convs) {
    const texts = [c.title ?? "", ...(c.messages ?? []).map(searchable)];
    const all = fold(texts.join("\n"));
    if (!words.every((w) => all.includes(w))) continue;
    // Extrait : le message qui contient tous les mots, sinon le premier qui contient le premier mot
    const msgs = texts.slice(1);
    const best = msgs.find((t) => words.every((w) => fold(t).includes(w))) ?? msgs.find((t) => fold(t).includes(words[0]));
    const w = words[0];
    const snippet = best ? snippetAround(best, Math.max(0, fold(best).indexOf(w)), w.length) : "";
    out.push({ id: c.id, title: c.title, updatedAt: c.updatedAt, snippet });
  }
  return out;
}

const dateFr = (t) => new Date(t).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });

/** Export Markdown lisible d'une conversation. */
export function toMarkdown(conv) {
  const lines = [`# ${conv.title || "Conversation"}`, "", `_${dateFr(conv.createdAt ?? conv.updatedAt)}${conv.model ? ` · modèle ${conv.model}` : ""} · exporté depuis AI Chat Sidebar_`, ""];
  for (const m of conv.messages ?? []) {
    if (m.role === "user") {
      lines.push("## Vous", "", m.display ?? m.content, "");
      if (m.attachments?.length) lines.push(`> Fichiers joints : ${m.attachments.map((x) => x.name).join(", ")}`, "");
      if (m.context) lines.push(`> Contexte joint : ${m.context.kind === "selection" ? "sélection de" : "page"} « ${m.context.title} »${m.context.url ? ` — ${m.context.url}` : ""}`, "");
    } else if (m.role === "assistant") {
      if (m.toolCalls?.length) lines.push(...m.toolCalls.map((t) => `> Outil utilisé : ${t.name}`), "");
      if (m.content) lines.push(`## Assistant${m.model ? ` (${m.model})` : ""}`, "", m.content, "");
      if (m.sources?.length) {
        lines.push("**Sources**", "");
        for (const s of m.sources) lines.push(`${s.n}. ${s.docName ?? "source"}${s.page ? `, p. ${s.page}` : ""}${s.url ? ` — ${s.url}` : ""}`);
        lines.push("");
      }
    }
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

/** Export JSON de toutes les conversations (format versionné). */
export function exportAll(convs) {
  return JSON.stringify({ format: "ai-chat-sidebar-conversations", version: 1, exportedAt: new Date().toISOString(), conversations: convs }, null, 2);
}

export const fileName = (conv, ext) => `${slug(conv.title || "conversation", 60).toLowerCase()}.${ext}`;

/** Télécharge un texte comme fichier (lien temporaire, sans autorisation « downloads »). */
export function download(doc, name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = doc.createElement("a");
  a.href = url;
  a.download = name;
  doc.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
