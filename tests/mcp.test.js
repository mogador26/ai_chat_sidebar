import test from "node:test";
import assert from "node:assert/strict";
import { McpClient, McpError, mcpResultToText } from "../lib/mcp.js";
import { listen, readBody, sse } from "./helpers.js";

const TOOLS_P1 = [{ name: "echo", description: "Répète", inputSchema: { type: "object", properties: { text: { type: "string" } } } }];
const TOOLS_P2 = [{ name: "fail", description: "Échoue", inputSchema: { type: "object" } }];

function handleRpc(body, state) {
  switch (body.method) {
    case "initialize":
      return { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "mock", version: "0.1" } };
    case "tools/list":
      return body.params?.cursor ? { tools: TOOLS_P2 } : { tools: TOOLS_P1, nextCursor: "page2" };
    case "tools/call": {
      state.calls.push(body.params);
      if (body.params.name === "echo") return { content: [{ type: "text", text: `echo:${body.params.arguments.text}` }, { type: "image", mimeType: "image/png", data: "AAAA" }] };
      if (body.params.name === "fail") return { content: [{ type: "text", text: "boom" }], isError: true };
      return { __error: { code: -32602, message: "Outil inconnu" } };
    }
    default:
      return { __error: { code: -32601, message: "no method" } };
  }
}

async function streamableServer({ token, useSse = false, expireAfterCalls = 0, pingInSse = false } = {}) {
  const state = { sessions: new Set(), requests: [], calls: [], gotPingReply: false, deleted: 0, initCount: 0 };
  let toolCallsSeen = 0;
  const srv = await listen(async (req, res) => {
    if (req.method === "DELETE") {
      state.deleted++;
      state.sessions.delete(req.headers["mcp-session-id"]);
      res.writeHead(200);
      return res.end();
    }
    const body = await readBody(req);
    state.requests.push({ headers: req.headers, body });
    if (token && req.headers.authorization !== `Bearer ${token}`) {
      res.writeHead(401, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "unauthorized" }));
    }
    // Réponse du client à une requête serveur (ping)
    if (body.id !== undefined && !body.method) {
      state.gotPingReply = body.id === "srv-ping" && body.result !== undefined;
      res.writeHead(202);
      return res.end();
    }
    const sid = req.headers["mcp-session-id"];
    if (body.method === "initialize") state.initCount++;
    if (body.method !== "initialize" && !state.sessions.has(sid)) {
      res.writeHead(404);
      return res.end("session inconnue");
    }
    if (body.id === undefined) {
      res.writeHead(202);
      return res.end();
    }
    if (body.method === "tools/call" && expireAfterCalls && ++toolCallsSeen === expireAfterCalls) {
      state.sessions.clear(); // le serveur "oublie" la session
      res.writeHead(404);
      return res.end("session expirée");
    }
    const out = handleRpc(body, state);
    const message = out.__error ? { jsonrpc: "2.0", id: body.id, error: out.__error } : { jsonrpc: "2.0", id: body.id, result: out };
    const headers = {};
    if (body.method === "initialize") {
      const newSid = `sess-${state.initCount}`;
      state.sessions.add(newSid);
      headers["Mcp-Session-Id"] = newSid;
    }
    if (useSse) {
      const s = sse(res, 200, headers);
      s.send({ jsonrpc: "2.0", method: "notifications/message", params: { level: "info", data: "log" } });
      if (pingInSse) s.send({ jsonrpc: "2.0", id: "srv-ping", method: "ping" });
      s.send(message);
      if (pingInSse) await new Promise((r) => setTimeout(r, 50)); // laisse le temps au client de répondre
      s.end();
    } else {
      res.writeHead(200, { "Content-Type": "application/json", ...headers });
      res.end(JSON.stringify(message));
    }
  });
  return { ...srv, state };
}

for (const useSse of [false, true]) {
  test(`MCP Streamable HTTP (${useSse ? "réponses SSE" : "réponses JSON"}) : init, session, pagination, appel d'outil, en-têtes`, async () => {
    const srv = await streamableServer({ token: "tok", useSse });
    try {
      const client = new McpClient({ url: srv.url + "/mcp", token: "tok", headers: { "X-Custom": "1" } });
      const tools = await client.listTools();
      assert.deepEqual(tools.map((t) => t.name), ["echo", "fail"]); // 2 pages
      assert.equal(client.serverInfo.name, "mock");

      const r = await client.callTool("echo", { text: "salut" });
      assert.equal(r.isError, false);
      assert.match(r.text, /^echo:salut\n\[image image\/png/);
      const f = await client.callTool("fail", {});
      assert.equal(f.isError, true);
      await assert.rejects(() => client.callTool("inconnu", {}), (e) => e instanceof McpError && e.code === -32602);

      const [init, inited, ...rest] = srv.state.requests;
      assert.equal(init.body.method, "initialize");
      assert.equal(init.headers["x-custom"], "1");
      assert.equal(init.headers.authorization, "Bearer tok");
      assert.match(init.headers.accept, /text\/event-stream/);
      assert.equal(init.headers["mcp-session-id"], undefined);
      assert.equal(inited.body.method, "notifications/initialized");
      assert.equal(inited.headers["mcp-session-id"], "sess-1");
      for (const q of rest) {
        assert.equal(q.headers["mcp-session-id"], "sess-1");
        assert.equal(q.headers["mcp-protocol-version"], "2025-06-18");
      }
      await client.close();
      assert.equal(srv.state.deleted, 1);
    } finally {
      await srv.close();
    }
  });
}

test("MCP : session expirée (404) => réinitialisation automatique et nouvel essai", async () => {
  const srv = await streamableServer({ expireAfterCalls: 1 });
  try {
    const client = new McpClient({ url: srv.url + "/mcp" });
    await client.listTools();
    const r = await client.callTool("echo", { text: "x" });
    assert.equal(r.text.split("\n")[0], "echo:x");
    assert.equal(srv.state.initCount, 2);
  } finally {
    await srv.close();
  }
});

test("MCP : requête ping du serveur dans le flux SSE => le client répond", async () => {
  const srv = await streamableServer({ useSse: true, pingInSse: true });
  try {
    const client = new McpClient({ url: srv.url + "/mcp" });
    await client.listTools();
    assert.equal(srv.state.gotPingReply, true);
  } finally {
    await srv.close();
  }
});

test("MCP : 401 remonté tel quel, sans repli sur l'ancien transport", async () => {
  const srv = await streamableServer({ token: "bon" });
  try {
    const client = new McpClient({ url: srv.url + "/mcp", token: "mauvais" });
    await assert.rejects(() => client.listTools(), (e) => e instanceof McpError && e.status === 401);
    assert.equal(srv.state.requests.length, 1);
  } finally {
    await srv.close();
  }
});

test("MCP : délai dépassé sur un appel d'outil", async () => {
  const srv = await listen(async (req, res) => {
    const body = await readBody(req);
    if (body.method === "initialize") {
      res.writeHead(200, { "Content-Type": "application/json", "Mcp-Session-Id": "s" });
      return res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { protocolVersion: "2025-06-18", capabilities: {} } }));
    }
    if (body.id === undefined) {
      res.writeHead(202);
      return res.end();
    }
    // tools/call : ne répond jamais
  });
  try {
    const client = new McpClient({ url: srv.url });
    await assert.rejects(() => client.callTool("x", {}, { timeoutMs: 150 }), /Délai dépassé/);
  } finally {
    await srv.close();
  }
});

test("MCP : annulation par l'utilisateur pendant un appel", async () => {
  const srv = await listen(async (req, res) => {
    const body = await readBody(req);
    if (body.method === "initialize") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { protocolVersion: "2025-06-18", capabilities: {} } }));
    }
    if (body.id === undefined) {
      res.writeHead(202);
      return res.end();
    }
  });
  try {
    const client = new McpClient({ url: srv.url });
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), 100);
    await assert.rejects(() => client.callTool("x", {}, { signal: ctrl.signal }), (e) => e.name === "AbortError");
  } finally {
    await srv.close();
  }
});

// ---- Ancien transport HTTP + SSE -----------------------------------------------------

async function legacyServer({ endpointValue = "/messages?sid=abc", token } = {}) {
  const streams = new Map();
  const state = { requests: [] };
  const srv = await listen(async (req, res) => {
    const u = new URL(req.url, "http://x");
    if (token && req.headers.authorization !== `Bearer ${token}`) {
      res.writeHead(401);
      return res.end();
    }
    if (req.method === "GET" && u.pathname === "/sse") {
      const s = sse(res);
      streams.set("abc", s);
      s.send(typeof endpointValue === "function" ? endpointValue(srv.url) : endpointValue, "endpoint");
      return;
    }
    if (req.method === "POST" && u.pathname === "/messages") {
      const body = await readBody(req);
      state.requests.push({ headers: req.headers, body });
      res.writeHead(202);
      res.end("Accepted");
      if (body.id === undefined) return;
      const out = handleRpc(body, { calls: [] });
      const message = out.__error ? { jsonrpc: "2.0", id: body.id, error: out.__error } : { jsonrpc: "2.0", id: body.id, result: out };
      streams.get(u.searchParams.get("sid"))?.send(message, "message");
      return;
    }
    res.writeHead(405); // POST /sse etc. : serveur historique
    res.end();
  });
  return { ...srv, state };
}

test("MCP : repli automatique sur HTTP+SSE (serveur historique)", async () => {
  const srv = await legacyServer({ token: "tok" });
  try {
    const client = new McpClient({ url: srv.url + "/sse", token: "tok" });
    const tools = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name), ["echo", "fail"]);
    const r = await client.callTool("echo", { text: "legacy" });
    assert.match(r.text, /^echo:legacy/);
    assert.equal(client.transport.kind, "sse");
    for (const q of srv.state.requests) assert.equal(q.headers.authorization, "Bearer tok");
    await client.close();
  } finally {
    await srv.close();
  }
});

test("MCP : transport 'sse' forcé", async () => {
  const srv = await legacyServer();
  try {
    const client = new McpClient({ url: srv.url + "/sse", transport: "sse" });
    assert.equal((await client.listTools()).length, 2);
    await client.close();
  } finally {
    await srv.close();
  }
});

test("MCP HTTP+SSE : endpoint sur une autre origine refusé (le token ne doit pas fuiter)", async () => {
  const srv = await legacyServer({ endpointValue: "http://evil.example.com/messages?sid=abc" });
  try {
    const client = new McpClient({ url: srv.url + "/sse", token: "secret", transport: "sse" });
    await assert.rejects(() => client.listTools(), /autre origine/);
  } finally {
    await srv.close();
  }
});

test("mcpResultToText : types de contenu", () => {
  assert.equal(
    mcpResultToText({
      content: [
        { type: "text", text: "a" },
        { type: "resource", resource: { uri: "file:///x", text: "contenu" } },
        { type: "resource", resource: { uri: "file:///y" } },
        { type: "resource_link", uri: "https://x", name: "doc" },
      ],
    }),
    "a\ncontenu\n[ressource file:///y]\n[lien : doc https://x]"
  );
  assert.equal(mcpResultToText({ structuredContent: { n: 1 } }), '{"n":1}');
  assert.equal(mcpResultToText({}), "");
});

// ---- Feature 013 : ressources et prompts --------------------------------------------------------------

import { resourceContentsToText, promptToText } from "../lib/mcp.js";
import { ToolRegistry, formatResources } from "../lib/tools.js";

function richServer({ caps = { tools: {}, resources: {}, prompts: {} } } = {}) {
  const methods = [];
  return listen(async (req, res) => {
    if (req.method === "DELETE") return res.writeHead(200), res.end();
    const body = await readBody(req);
    if (body.id === undefined) return res.writeHead(202), res.end();
    methods.push(body.method);
    const ok = (result, h = {}) => (res.writeHead(200, { "Content-Type": "application/json", ...h }), res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, result })));
    const p = body.params ?? {};
    switch (body.method) {
      case "initialize":
        return ok({ protocolVersion: "2025-06-18", capabilities: caps, serverInfo: { name: "riche" } }, { "Mcp-Session-Id": "r1" });
      case "tools/list":
        return ok({ tools: TOOLS_P1 });
      case "resources/list":
        return ok(p.cursor === "2" ? { resources: [{ uri: "file:///logo.png", name: "logo", mimeType: "image/png" }], nextCursor: "2" } : { resources: [{ uri: "doc://contrat", name: "contrat", title: "Contrat cadre", mimeType: "text/markdown", description: "Conditions générales" }], nextCursor: "2" });
      case "resources/read":
        if (p.uri === "doc://contrat") return ok({ contents: [{ uri: p.uri, mimeType: "text/markdown", text: "Paiement à 30 jours." }] });
        if (p.uri === "file:///logo.png") return ok({ contents: [{ uri: p.uri, mimeType: "image/png", blob: "iVBORw0KGgo=" }] });
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, error: { code: -32002, message: "Ressource introuvable" } }));
      case "prompts/list":
        return ok({ prompts: [{ name: "revue", title: "Revue de contrat", description: "Analyse une clause", arguments: [{ name: "clause", description: "Texte de la clause", required: true }, { name: "ton" }] }] });
      case "prompts/get":
        return ok({ description: "Revue", messages: [{ role: "user", content: { type: "text", text: `Analyse la clause : ${p.arguments.clause} (ton ${p.arguments.ton ?? "neutre"})` } }, { role: "user", content: { type: "image", mimeType: "image/png", data: "AA" } }] });
      default:
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, error: { code: -32601, message: "no method" } }));
    }
  }).then((srv) => ({ ...srv, methods }));
}

test("MCP : ressources (pagination, curseur répété ignoré) et prompts, seulement si le serveur les annonce", async () => {
  const srv = await richServer();
  try {
    const c = new McpClient({ url: srv.url + "/mcp" });
    const res = await c.listResources();
    assert.deepEqual(res.map((r) => r.uri), ["doc://contrat", "file:///logo.png"], "deux pages, puis arrêt sur le curseur déjà vu");
    assert.equal((await c.readResource("doc://contrat")).text, "[doc://contrat · text/markdown]\nPaiement à 30 jours.");
    assert.equal((await c.readResource("file:///logo.png")).text, "[file:///logo.png · image/png] contenu binaire (image/png, 8 octets) — non transmis au modèle.");
    await assert.rejects(c.readResource("doc://absent"), /introuvable/);
    const prompts = await c.listPrompts();
    assert.equal(prompts[0].name, "revue");
    const g = await c.getPrompt("revue", { clause: "Article 4", ton: 3 });
    assert.equal(g.text, "Analyse la clause : Article 4 (ton 3)\n\n[image image/png — non reprise]");
    await c.close();
  } finally {
    await srv.close();
  }

  const bare = await richServer({ caps: { tools: {} } });
  try {
    const c = new McpClient({ url: bare.url + "/mcp" });
    assert.deepEqual(await c.listResources(), []);
    assert.deepEqual(await c.listPrompts(), []);
    assert.ok(!bare.methods.includes("resources/list") && !bare.methods.includes("prompts/list"), "aucune requête non annoncée");
    await c.close();
  } finally {
    await bare.close();
  }
});

test("registre : ressources MCP exposées au modèle comme outils (liste, lecture), prompts disponibles pour l'interface", async () => {
  const srv = await richServer();
  try {
    const cfg = { mcpServers: [{ id: "s1", name: "Juridique", url: srv.url + "/mcp", enabled: true }], remoteRag: [], settings: { ragCollectionIds: [], maxToolResultChars: 20000 } };
    const reg = new ToolRegistry({ getConfig: async () => cfg, listCollections: async () => [], ragSearch: async () => ({ results: [], warnings: [] }) });
    const { tools, status } = await reg.refresh();
    const names = tools.map((t) => t.wireName);
    assert.ok(names.includes("Juridique__resources_list") && names.includes("Juridique__resource_read"), names.join());
    const read = tools.find((t) => t.name === "resource_read");
    assert.match(read.description, /doc:\/\/contrat \(contrat\)/);
    assert.deepEqual(read.inputSchema.required, ["uri"]);
    assert.equal(read.approvalKey, "mcp:s1:resources/read");
    assert.deepEqual([status[0].toolCount, status[0].resourceCount, status[0].promptCount], [1, 2, 1]);

    assert.match((await reg.call("Juridique__resources_list", {})).text, /^- doc:\/\/contrat — Contrat cadre \(text\/markdown\) : Conditions générales/);
    assert.equal((await reg.call("Juridique__resource_read", { uri: "doc://contrat" })).text, "[doc://contrat · text/markdown]\nPaiement à 30 jours.");
    const missing = await reg.call("Juridique__resource_read", {});
    assert.equal(missing.isError, true);

    const [p] = reg.prompts();
    assert.deepEqual([p.serverId, p.serverName, p.title, p.arguments.map((a) => [a.name, a.required])], ["s1", "Juridique", "Revue de contrat", [["clause", true], ["ton", false]]]);
    assert.equal(await reg.getPrompt("s1", "revue", { clause: "Art. 2" }), "Analyse la clause : Art. 2 (ton neutre)\n\n[image image/png — non reprise]");
    assert.equal(formatResources([]), "Aucune ressource.");
    await reg.close?.();
  } finally {
    await srv.close();
  }
});

test("resourceContentsToText / promptToText : contenus variés", () => {
  assert.equal(resourceContentsToText({ contents: [{ text: "a" }, { uri: "x://b", blob: "AAAA" }] }), "a\n\n[x://b] contenu binaire (type inconnu, 3 octets) — non transmis au modèle.");
  assert.equal(promptToText({ messages: [{ role: "assistant", content: { type: "text", text: "OK" } }, { role: "user", content: { type: "resource", resource: { uri: "r://1", text: "R" } } }] }), "(Réponse attendue de l'assistant :)\nOK\n\nR");
  assert.equal(promptToText({}), "");
});
