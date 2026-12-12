// Feature 028 : connexion OAuth aux serveurs MCP (découverte, enregistrement, PKCE, jetons, renouvellement).
import test from "node:test";
import assert from "node:assert/strict";
import { oauthWorld } from "./oauth-world.js";
import { parseWwwAuthenticate, discoverResource, discoverAuthServer, login, refreshTokens, needsRefresh, parseRedirect, assertSecure, OAuthError } from "../lib/oauth.js";
import { McpClient } from "../lib/mcp.js";

test("en-tête WWW-Authenticate, sécurité des adresses, réponse de connexion", () => {
  assert.deepEqual(parseWwwAuthenticate('Bearer resource_metadata="https://x/.well-known/oauth-protected-resource", scope="a b"'), { resource_metadata: "https://x/.well-known/oauth-protected-resource", scope: "a b" });
  assert.deepEqual(parseWwwAuthenticate("Basic realm=x"), {});
  assert.throws(() => assertSecure("http://auth.example/token", "Jetons"), /HTTPS obligatoire/);
  assert.doesNotThrow(() => assertSecure("http://localhost:9000/token", "Jetons"));
  assert.throws(() => parseRedirect("https://r/?error=access_denied&state=s", "s"), /Connexion refusée/);
  assert.throws(() => parseRedirect("https://r/?code=c&state=autre", "s"), /state différent/);
  assert.equal(parseRedirect("https://r/?code=c&state=s", "s"), "c");
});

test("connexion complète : 401 → découverte → enregistrement → PKCE → jetons → outils ; renouvellement", async () => {
  const w = await oauthWorld();
  try {
    const mcpUrl = `${w.url}/mcp`;
    // Sans jeton : 401 avec l'adresse des métadonnées, exposée par l'erreur MCP
    const e = await new McpClient({ url: mcpUrl, transport: "streamable" }).connect().catch((x) => x);
    assert.equal(e.status, 401);
    assert.match(e.wwwAuthenticate, /resource_metadata=/);
    const info = await discoverResource(mcpUrl, { wwwAuthenticate: e.wwwAuthenticate });
    assert.deepEqual(info, { issuer: `${w.url}/auth`, resource: mcpUrl, scope: "mcp:tools", prmFound: true });
    const meta = await discoverAuthServer(info.issuer);
    assert.equal(meta.tokenEndpoint, `${w.url}/auth/token`);
    const oauth = await login({ mcpUrl, resourceInfo: info, launch: w.launch, redirectUri: "https://abc.extensions.allizom.org/" });
    assert.equal(oauth.clientId, "client-123");
    assert.equal(oauth.accessToken, "at-1");
    assert.equal(oauth.refreshToken, "rt-1");
    assert.ok(oauth.expiresAt > Date.now() + 3500_000);
    // Le client MCP utilise le jeton d'accès
    const tools = await new McpClient({ url: mcpUrl, transport: "streamable", oauth }).listTools();
    assert.deepEqual(tools.map((t) => t.name), ["dossiers"]);
    // Renouvellement avant expiration
    assert.equal(needsRefresh({ ...oauth, expiresAt: Date.now() + 30_000 }), true);
    assert.equal(needsRefresh(oauth), false);
    const r = await refreshTokens(oauth);
    assert.equal(r.accessToken, "at-r1");
    assert.equal(r.refreshToken, "rt-1", "jeton de renouvellement conservé s'il n'est pas remplacé");
  } finally {
    await w.close();
  }
});

test("sans enregistrement automatique : identifiant client exigé (message clair), sinon utilisé", async () => {
  const w = await oauthWorld({ dcr: false });
  try {
    const mcpUrl = `${w.url}/mcp`;
    await assert.rejects(login({ mcpUrl, launch: w.launch, redirectUri: "https://abc.extensions.allizom.org/" }), (e) => e instanceof OAuthError && /saisissez un identifiant client/.test(e.message));
    const oauth = await login({ mcpUrl, launch: w.launch, redirectUri: "https://abc.extensions.allizom.org/", clientId: "mon-client" });
    assert.equal(oauth.clientId, "mon-client");
    await assert.rejects(login({ mcpUrl, launch: async () => null, redirectUri: "https://r/", clientId: "c" }), /annulée/);
  } finally {
    await w.close();
  }
});

test("registre d'outils : serveur protégé signalé « authentification requise », puis outils après connexion ; jeton expiré renouvelé", async () => {
  const { ToolRegistry } = await import("../lib/tools.js");
  const w = await oauthWorld();
  try {
    const server = { id: "s1", name: "Dossiers", url: `${w.url}/mcp`, enabled: true, transport: "streamable", headers: {} };
    const cfg = { mcpServers: [server], remoteRag: [], settings: { ragCollectionIds: [], maxToolResultChars: 20000 } };
    let saved = null;
    const reg = new ToolRegistry({
      getConfig: async () => cfg,
      refreshOAuth: async (s) => {
        const t = await refreshTokens(s.oauth);
        saved = { ...s, oauth: { ...s.oauth, ...t } };
        cfg.mcpServers = [saved];
        return saved;
      },
    });
    let r = await reg.refresh();
    assert.equal(r.status[0].needsAuth, true);
    assert.match(r.status[0].error, /Authentification requise/);
    const oauth = await login({ mcpUrl: server.url, launch: w.launch, redirectUri: "https://abc.extensions.allizom.org/" });
    // Jeton présenté comme expiré : renouvelé avant la connexion
    cfg.mcpServers = [{ ...server, oauth: { ...oauth, expiresAt: Date.now() + 1000 } }];
    r = await reg.refresh({ force: true });
    assert.equal(r.status[0].ok, true, r.status[0].error);
    assert.deepEqual(r.tools.map((t) => t.wireName), ["Dossiers__dossiers"]);
    assert.equal(saved.oauth.accessToken, "at-r1");
    await reg.close?.();
  } finally {
    await w.close();
  }
});
