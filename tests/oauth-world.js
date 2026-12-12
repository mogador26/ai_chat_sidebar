// Serveur MCP protégé par OAuth + serveur d'autorisation simulés (features 028) — partagé par les tests.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { listen, readBody } from "./helpers.js";

/** Serveur MCP protégé + serveur d'autorisation simulés (même hôte local). */
export async function oauthWorld({ dcr = true } = {}) {
  const log = [];
  const codes = new Map();
  const tokens = new Set();
  let refreshCount = 0;
  const srv = await listen(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const base = `http://${req.headers.host}`;
    const json = (code, o, h = {}) => (res.writeHead(code, { "Content-Type": "application/json", ...h }), res.end(JSON.stringify(o)));
    log.push(`${req.method} ${url.pathname}`);
    if (url.pathname === "/.well-known/oauth-protected-resource/mcp") return json(200, { resource: `${base}/mcp`, authorization_servers: [`${base}/auth`], scopes_supported: ["mcp:tools"] });
    if (url.pathname === "/.well-known/oauth-authorization-server/auth")
      return json(200, { issuer: `${base}/auth`, authorization_endpoint: `${base}/auth/authorize`, token_endpoint: `${base}/auth/token`, ...(dcr ? { registration_endpoint: `${base}/auth/register` } : {}), code_challenge_methods_supported: ["S256"] });
    if (url.pathname === "/auth/register") {
      const b = await readBody(req);
      assert.equal(b.token_endpoint_auth_method, "none");
      return json(201, { client_id: "client-123", redirect_uris: b.redirect_uris });
    }
    if (url.pathname === "/auth/token") {
      let body = "";
      for await (const c of req) body += c;
      const p = new URLSearchParams(body);
      if (p.get("grant_type") === "authorization_code") {
        const c = codes.get(p.get("code"));
        const ok = c && c.clientId === p.get("client_id") && c.challenge === crypto.createHash("sha256").update(p.get("code_verifier")).digest("base64url") && p.get("resource") === `${base}/mcp`;
        if (!ok) return json(400, { error: "invalid_grant" });
        tokens.add("at-1");
        return json(200, { access_token: "at-1", refresh_token: "rt-1", expires_in: 3600, token_type: "Bearer", scope: "mcp:tools" });
      }
      if (p.get("grant_type") === "refresh_token" && p.get("refresh_token") === "rt-1") {
        refreshCount++;
        tokens.add(`at-r${refreshCount}`);
        return json(200, { access_token: `at-r${refreshCount}`, expires_in: 3600 });
      }
      return json(400, { error: "invalid_grant" });
    }
    if (url.pathname === "/mcp") {
      const auth = req.headers.authorization ?? "";
      if (!tokens.has(auth.replace(/^Bearer /, ""))) return json(401, { error: "unauthorized" }, { "WWW-Authenticate": `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp", scope="mcp:tools"` });
      const b = await readBody(req);
      if (!b || b.id === undefined) return res.writeHead(202), res.end();
      if (b.method === "initialize") return json(200, { jsonrpc: "2.0", id: b.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} } } });
      if (b.method === "tools/list") return json(200, { jsonrpc: "2.0", id: b.id, result: { tools: [{ name: "dossiers", description: "Liste les dossiers", inputSchema: { type: "object" } }] } });
      return json(200, { jsonrpc: "2.0", id: b.id, result: {} });
    }
    json(404, {});
  });
  // Simule la page de connexion : vérifie la requête puis redirige avec un code
  const launch = async (authUrl) => {
    const u = new URL(authUrl);
    const p = u.searchParams;
    assert.equal(p.get("response_type"), "code");
    assert.equal(p.get("code_challenge_method"), "S256");
    assert.equal(p.get("resource"), `${srv.url}/mcp`);
    assert.equal(p.get("scope"), "mcp:tools");
    const code = `code-${codes.size}`;
    codes.set(code, { clientId: p.get("client_id"), challenge: p.get("code_challenge") });
    return `${p.get("redirect_uri")}?code=${code}&state=${p.get("state")}`;
  };
  return { ...srv, log, launch, get refreshCount() { return refreshCount; } };
}

