// Feature 019 : contenu d'une sauvegarde complète (collecte) et restauration (fusion).
// Règles de sécurité identiques à l'import de configuration : les autorisations « toujours autoriser » et la
// désactivation des confirmations d'outils ne sont jamais restaurées.
import * as store from "./storage.js";
import * as ragdb from "./ragdb.js";

export const PARTS = {
  config: "Configuration : fournisseurs, serveurs MCP, services RAG (avec leurs clés d'API) et réglages",
  prompts: "Prompts personnels et assistants",
  conversations: "Conversations",
  rag: "Collections documentaires (documents, extraits, embeddings)",
  energy: "Bilan énergie",
};

const NEVER_RESTORED = ["approvedTools", "confirmTools", "userPrompts", "assistants", "activeAssistantId"];

export async function collectBackup(include) {
  const cfg = await store.loadConfig({ policy: false }); // sans la stratégie de l'organisation (feature 035)
  if (include.config && cfg.vaultLocked) throw new Error("Clés API verrouillées : déverrouillez-les (mot de passe principal) avant de sauvegarder la configuration.");
  const contents = {};
  if (include.config) {
    const settings = Object.fromEntries(Object.entries(cfg.settings).filter(([k]) => !NEVER_RESTORED.includes(k)));
    contents.config = { providers: cfg.providers, mcpServers: cfg.mcpServers, remoteRag: cfg.remoteRag, settings };
  }
  if (include.prompts) contents.prompts = { userPrompts: cfg.settings.userPrompts ?? [], assistants: cfg.settings.assistants ?? [] };
  if (include.conversations) contents.conversations = (await Promise.all((await store.listConversations()).map((c) => store.loadConversation(c.id)))).filter(Boolean);
  if (include.rag) contents.rag = (await Promise.all((await ragdb.listCollections()).map((c) => ragdb.exportCollection(c.id)))).filter(Boolean);
  if (include.energy) contents.energyLog = await store.loadEnergyLog();
  return { format: "ai-chat-sidebar-backup", version: 1, createdAt: new Date().toISOString(), contents };
}

const mergeById = (current, incoming) => {
  const out = new Map((current ?? []).map((x) => [x.id, x]));
  for (const x of incoming ?? []) if (x?.id) out.set(x.id, x);
  return [...out.values()];
};

/** Restaure (fusion : même identifiant remplacé, le reste ajouté). Renvoie un compte rendu. */
export async function restoreBackup(payload) {
  const c = payload?.contents ?? {};
  const cur = await store.loadConfig();
  const done = [];
  if (c.config) {
    if (cur.vaultLocked) throw new Error("Clés API verrouillées : déverrouillez-les (mot de passe principal) avant de restaurer la configuration.");
    await store.saveProviders(mergeById(cur.providers, c.config.providers).map((x) => store.newProvider(x)));
    await store.saveMcpServers(mergeById(cur.mcpServers, c.config.mcpServers).map((x) => store.newMcpServer(x)));
    await store.saveRemoteRag(mergeById(cur.remoteRag, c.config.remoteRag).map((x) => store.newRemoteRag(x)));
    const settings = Object.fromEntries(Object.entries(c.config.settings ?? {}).filter(([k]) => !NEVER_RESTORED.includes(k)));
    await store.saveSettings(settings);
    done.push(`${c.config.providers?.length ?? 0} fournisseur(s), ${c.config.mcpServers?.length ?? 0} serveur(s) MCP, réglages`);
  }
  if (c.prompts) {
    const s = (await store.loadConfig()).settings;
    await store.saveSettings({ userPrompts: mergeById(s.userPrompts, c.prompts.userPrompts), assistants: mergeById(s.assistants, c.prompts.assistants) });
    done.push(`${c.prompts.userPrompts?.length ?? 0} prompt(s), ${c.prompts.assistants?.length ?? 0} assistant(s)`);
  }
  if (c.conversations) {
    for (const conv of c.conversations) await store.importConversation(conv);
    done.push(`${c.conversations.length} conversation(s)`);
  }
  if (c.rag) {
    for (const dump of c.rag) await ragdb.importCollection(dump);
    done.push(`${c.rag.length} collection(s)`);
  }
  if (c.energyLog?.days) {
    const log = await store.loadEnergyLog();
    await store.saveEnergyLog({ version: 1, days: { ...log.days, ...c.energyLog.days } });
    done.push(`bilan énergie (${Object.keys(c.energyLog.days).length} jour(s))`);
  }
  return done;
}
