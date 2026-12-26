// Assemblage des services partagés (sidebar et options) : config, embeddings, recherche RAG, registre d'outils.
import { loadConfig, saveMcpServers } from "./storage.js";
import { refreshTokens } from "./oauth.js";
import { applyAssistantToConfig } from "./assistants.js";
import { isLocalProvider } from "./redact.js";
import { embed } from "./llm.js";
import * as ragdb from "./ragdb.js";
import { ToolRegistry } from "./tools.js";

export function createServices() {
  // Le registre d'outils voit les réglages de l'assistant actif (collections, web, serveurs MCP) — feature 016
  const getConfig = async () => applyAssistantToConfig(await loadConfig());

  /** cfg = { providerId, model } enregistrés dans la collection : on embarque la requête avec le même modèle. */
  const getEmbedder = async (cfg) => {
    const { providers } = await loadConfig();
    const p = providers.find((x) => x.id === cfg.providerId);
    if (!p) return null;
    if (p.blocked) throw new Error(`fournisseur d'embeddings « ${p.name} » bloqué : ${p.blocked}`); // stratégie (035)
    return (texts, signal) => embed(p, cfg.model, texts, { signal });
  };

  // Recherche (question de l'utilisateur) : l'assistant confidentiel écarte les embeddings distants (feature 023).
  // L'indexation (paramètres) n'est pas concernée.
  const searchEmbedder = async (cfg) => {
    const { providers, settings } = await getConfig();
    const p = providers.find((x) => x.id === cfg.providerId);
    if (p && settings.localOnly && !isLocalProvider(p)) throw new Error(`modèle d'embeddings distant (${p.name}) écarté par l'assistant confidentiel`);
    return getEmbedder(cfg);
  };
  const ragSearch = (params) => ragdb.search({ ...params, getEmbedder: searchEmbedder });

  // OAuth MCP (feature 028) : renouvelle les jetons et les enregistre (chiffrés)
  const refreshOAuth = async (server) => {
    const tokens = await refreshTokens(server.oauth);
    const updated = { ...server, oauth: { ...server.oauth, ...tokens } };
    const { mcpServers } = await loadConfig();
    await saveMcpServers(mcpServers.map((m) => (m.id === server.id ? { ...m, oauth: updated.oauth } : m)));
    return updated;
  };

  const registry = new ToolRegistry({
    getConfig,
    listCollections: ragdb.listCollections,
    ragSearch,
    refreshOAuth,
  });

  return { getConfig, getEmbedder, ragSearch, registry, refreshOAuth };
}
