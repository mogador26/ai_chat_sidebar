import test from "node:test";
import assert from "node:assert/strict";
import { chat, listModels, embed, LLMError, describeError, normalizeHistory, parseRetryAfter } from "../lib/llm.js";
import { listen, readBody, sse, sleep } from "./helpers.js";

const TOKEN = "sk-secret-token-123";
const WEATHER_TOOL = {
  name: "get_weather",
  description: "Météo",
  inputSchema: { type: "object", properties: { city: { type: "string" } }, required: ["city"] },
};

// ---- Serveur OpenAI simulé -----------------------------------------------------

async function openaiServer(seen) {
  return listen(async (req, res) => {
    const body = await readBody(req);
    seen.push({ url: req.url, headers: req.headers, body });
    if (req.url === "/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ data: [{ id: "zeta" }, { id: "alpha" }, { id: "alpha" }] }));
    }
    if (req.url === "/v1/embeddings") {
      res.writeHead(200, { "Content-Type": "application/json" });
      // volontairement dans le désordre : le client doit trier par index
      return res.end(
        JSON.stringify({
          data: body.input.map((t, i) => ({ index: i, embedding: [3, 4, i] })).reverse(),
        })
      );
    }
    if (req.headers.authorization !== `Bearer ${TOKEN}`) {
      res.writeHead(401, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: { message: "Invalid API key" } }));
    }
    const last = body.messages[body.messages.length - 1];
    const s = sse(res);
    if (body.model === "slow") {
      s.send({ choices: [{ delta: { content: "début" } }] });
      await sleep(400);
      s.send({ choices: [{ delta: { content: " fin" } }] });
      return s.end();
    }
    if (last.role === "user" && body.tools?.length) {
      // appel d'outil en trois morceaux, deux appels parallèles
      s.send({ choices: [{ delta: { role: "assistant", content: "Je regarde. " } }] });
      s.send({ choices: [{ delta: { tool_calls: [{ index: 0, id: "call_a", type: "function", function: { name: "get_weather", arguments: "" } }] } }] });
      s.send({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '{"city":' } }] } }] });
      s.send({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"Paris"}' } }] } }] });
      s.send({ choices: [{ delta: { tool_calls: [{ index: 1, id: "call_b", type: "function", function: { name: "get_weather", arguments: '{"city":"Rome"}' } }] } }] });
      s.send({ choices: [{ delta: {}, finish_reason: "tool_calls" }] });
      s.send("[DONE]");
    } else {
      s.send({ choices: [{ delta: { reasoning_content: "réflexion" } }] });
      s.send({ choices: [{ delta: { content: "Il fait " } }] });
      s.send({ choices: [{ delta: { content: "beau." } }] });
      s.send({ choices: [{ delta: {}, finish_reason: "stop" }] });
      s.send("[DONE]");
    }
    s.end();
  });
}

test("OpenAI : streaming texte + raisonnement, en-têtes, conversion des messages", async () => {
  const seen = [];
  const srv = await openaiServer(seen);
  try {
    const provider = { type: "openai", baseUrl: srv.url + "/v1/", token: TOKEN, headers: { "X-Test": "1" } };
    const deltas = [];
    const r = await chat({
      provider,
      model: "m",
      system: "Sois bref.",
      messages: [{ role: "user", content: "Salut" }],
      temperature: 0.2,
      onText: (d) => deltas.push(d),
    });
    assert.equal(r.content, "Il fait beau.");
    assert.equal(r.reasoning, "réflexion");
    assert.equal(r.finishReason, "stop");
    assert.deepEqual(deltas, ["Il fait ", "beau."]);
    const req = seen.at(-1);
    assert.equal(req.url, "/v1/chat/completions");
    assert.equal(req.headers["x-test"], "1");
    assert.equal(req.body.stream, true);
    assert.equal(req.body.temperature, 0.2);
    assert.deepEqual(req.body.messages, [
      { role: "system", content: "Sois bref." },
      { role: "user", content: "Salut" },
    ]);
    assert.equal(req.body.tools, undefined);
  } finally {
    await srv.close();
  }
});

test("OpenAI : appels d'outils fragmentés et parallèles, puis aller-retour avec les résultats", async () => {
  const seen = [];
  const srv = await openaiServer(seen);
  try {
    const provider = { type: "openai", baseUrl: srv.url + "/v1", token: TOKEN };
    const messages = [{ role: "user", content: "Météo ?" }];
    const r = await chat({ provider, model: "m", messages, tools: [WEATHER_TOOL] });
    assert.equal(r.content, "Je regarde. ");
    assert.equal(r.toolCalls.length, 2);
    assert.deepEqual(r.toolCalls[0].arguments, { city: "Paris" });
    assert.deepEqual(r.toolCalls[1].arguments, { city: "Rome" });
    assert.equal(r.toolCalls[0].id, "call_a");
    const body = seen.at(-1).body;
    assert.deepEqual(body.tools[0], {
      type: "function",
      function: { name: "get_weather", description: "Météo", parameters: WEATHER_TOOL.inputSchema },
    });

    messages.push({ role: "assistant", content: r.content, toolCalls: r.toolCalls });
    messages.push({ role: "tool", toolCallId: "call_a", name: "get_weather", content: "Soleil" });
    messages.push({ role: "tool", toolCallId: "call_b", name: "get_weather", content: "Pluie", isError: true });
    const r2 = await chat({ provider, model: "m", messages, tools: [WEATHER_TOOL] });
    assert.equal(r2.content, "Il fait beau.");
    const sent = seen.at(-1).body.messages;
    assert.equal(sent[1].role, "assistant");
    assert.equal(sent[1].tool_calls[0].function.arguments, '{"city":"Paris"}');
    assert.deepEqual(sent[2], { role: "tool", tool_call_id: "call_a", content: "Soleil" });
    assert.deepEqual(sent[3], { role: "tool", tool_call_id: "call_b", content: "Pluie" });
  } finally {
    await srv.close();
  }
});

test("OpenAI : erreur 401 lisible, sans fuite du token", async () => {
  const srv = await openaiServer([]);
  try {
    const provider = { type: "openai", baseUrl: srv.url + "/v1", token: "mauvais-token" };
    await assert.rejects(
      () => chat({ provider, model: "m", messages: [{ role: "user", content: "x" }] }),
      (e) => {
        assert.ok(e instanceof LLMError);
        assert.equal(e.status, 401);
        assert.match(e.message, /Invalid API key/);
        assert.ok(!e.message.includes("mauvais-token"));
        assert.match(describeError(e, provider), /token/);
        return true;
      }
    );
  } finally {
    await srv.close();
  }
});

test("OpenAI : annulation en cours de stream renvoie le texte partiel", async () => {
  const srv = await openaiServer([]);
  try {
    const provider = { type: "openai", baseUrl: srv.url + "/v1", token: TOKEN };
    const ctrl = new AbortController();
    const r = await chat({
      provider,
      model: "slow",
      messages: [{ role: "user", content: "x" }],
      signal: ctrl.signal,
      onText: () => ctrl.abort(),
    });
    assert.equal(r.aborted, true);
    assert.equal(r.content, "début");
    assert.deepEqual(r.toolCalls, []);
  } finally {
    await srv.close();
  }
});

test("OpenAI : serveur qui ignore stream:true (réponse JSON)", async () => {
  const srv = await listen(async (req, res) => {
    await readBody(req);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: "réponse complète", tool_calls: [{ id: "t1", function: { name: "f", arguments: '{"a":1}' } }] }, finish_reason: "tool_calls" }] }));
  });
  try {
    const r = await chat({ provider: { type: "openai", baseUrl: srv.url }, model: "m", messages: [{ role: "user", content: "x" }] });
    assert.equal(r.content, "réponse complète");
    assert.deepEqual(r.toolCalls[0].arguments, { a: 1 });
  } finally {
    await srv.close();
  }
});

test("OpenAI : arguments JSON invalides => argsError, historique conservé valide", async () => {
  const srv = await listen(async (req, res) => {
    await readBody(req);
    const s = sse(res);
    s.send({ choices: [{ delta: { tool_calls: [{ index: 0, id: "x", function: { name: "f", arguments: '{"a": ' } }] } }] });
    s.send("[DONE]");
    s.end();
  });
  try {
    const r = await chat({ provider: { type: "openai", baseUrl: srv.url }, model: "m", messages: [{ role: "user", content: "x" }] });
    assert.match(r.toolCalls[0].argsError, /invalides/);
    assert.equal(r.toolCalls[0].argumentsRaw, "{}");
  } finally {
    await srv.close();
  }
});

test("listModels (OpenAI) : dédoublonné et trié ; embeddings triés par index et normalisés", async () => {
  const seen = [];
  const srv = await openaiServer(seen);
  try {
    const provider = { type: "openai", baseUrl: srv.url + "/v1", token: TOKEN };
    assert.deepEqual(await listModels(provider), ["alpha", "zeta"]);
    const vecs = await embed(provider, "emb", ["a", "b"]);
    assert.equal(vecs.length, 2);
    assert.ok(vecs[0] instanceof Float32Array);
    const norm = Math.hypot(...vecs[1]);
    assert.ok(Math.abs(norm - 1) < 1e-6);
    // index 1 => embedding [3,4,1]
    assert.ok(vecs[1][2] > vecs[0][2]);
    await assert.rejects(() => embed({ type: "anthropic" }, "m", ["x"]), /Anthropic/);
  } finally {
    await srv.close();
  }
});

// ---- Anthropic -------------------------------------------------------------------

test("Anthropic : en-têtes, streaming texte + outil, conversion des tool_result", async () => {
  const seen = [];
  const srv = await listen(async (req, res) => {
    const body = await readBody(req);
    seen.push({ url: req.url, headers: req.headers, body });
    if (req.url.startsWith("/v1/models")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ data: [{ id: "claude-x" }] }));
    }
    const s = sse(res);
    const last = body.messages.at(-1);
    s.send({ type: "message_start", message: { usage: { input_tokens: 5 } } }, "message_start");
    if (last.role === "user" && typeof last.content[0]?.text === "string") {
      s.send({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }, "content_block_start");
      s.send({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Voyons. " } }, "content_block_delta");
      s.send({ type: "content_block_stop", index: 0 }, "content_block_stop");
      s.send({ type: "content_block_start", index: 1, content_block: { type: "tool_use", id: "toolu_1", name: "get_weather", input: {} } }, "content_block_start");
      s.send({ type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: '{"ci' } }, "content_block_delta");
      s.send({ type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: 'ty":"Oslo"}' } }, "content_block_delta");
      s.send({ type: "content_block_stop", index: 1 }, "content_block_stop");
      s.send({ type: "message_delta", delta: { stop_reason: "tool_use" } }, "message_delta");
    } else {
      s.send({ type: "ping" }, "ping");
      s.send({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }, "content_block_start");
      s.send({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Neige." } }, "content_block_delta");
      s.send({ type: "message_delta", delta: { stop_reason: "end_turn" } }, "message_delta");
    }
    s.send({ type: "message_stop" }, "message_stop");
    s.end();
  });
  try {
    for (const baseUrl of [srv.url, srv.url + "/v1/"]) {
      const provider = { type: "anthropic", baseUrl, token: TOKEN };
      assert.deepEqual(await listModels(provider), ["claude-x"]);
      const messages = [{ role: "user", content: "Météo ?" }];
      const r = await chat({ provider, model: "claude-x", system: "Sys", messages, tools: [WEATHER_TOOL], maxTokens: 1234 });
      assert.equal(r.content, "Voyons. ");
      assert.equal(r.finishReason, "tool_use");
      assert.deepEqual(r.toolCalls[0].arguments, { city: "Oslo" });
      const req = seen.at(-1);
      assert.equal(req.url, "/v1/messages");
      assert.equal(req.headers["x-api-key"], TOKEN);
      assert.equal(req.headers["anthropic-version"], "2023-06-01");
      assert.equal(req.body.max_tokens, 1234);
      assert.equal(req.body.system, "Sys");
      assert.deepEqual(req.body.tools[0], { name: "get_weather", description: "Météo", input_schema: WEATHER_TOOL.inputSchema });

      messages.push({ role: "assistant", content: r.content, toolCalls: r.toolCalls });
      messages.push({ role: "tool", toolCallId: "toolu_1", name: "get_weather", content: "Neige", isError: false });
      const r2 = await chat({ provider, model: "claude-x", messages, tools: [WEATHER_TOOL] });
      assert.equal(r2.content, "Neige.");
      const sent = seen.at(-1).body.messages;
      assert.deepEqual(sent[1].content, [
        { type: "text", text: "Voyons. " },
        { type: "tool_use", id: "toolu_1", name: "get_weather", input: { city: "Oslo" } },
      ]);
      assert.deepEqual(sent[2], { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_1", content: "Neige", is_error: false }] });
    }
  } finally {
    await srv.close();
  }
});

test("Anthropic : plusieurs tool_result fusionnés dans un seul message utilisateur", async () => {
  const seen = [];
  const srv = await listen(async (req, res) => {
    seen.push(await readBody(req));
    const s = sse(res);
    s.send({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } });
    s.send({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "ok" } });
    s.end();
  });
  try {
    const calls = [
      { id: "a", name: "f", arguments: {}, argumentsRaw: "{}" },
      { id: "b", name: "f", arguments: {}, argumentsRaw: "{}" },
    ];
    await chat({
      provider: { type: "anthropic", baseUrl: srv.url },
      model: "m",
      messages: [
        { role: "user", content: "x" },
        { role: "assistant", content: "", toolCalls: calls },
        { role: "tool", toolCallId: "a", content: "ra" },
        { role: "tool", toolCallId: "b", content: "rb" },
      ],
    });
    const msgs = seen[0].messages;
    assert.equal(msgs.length, 3);
    assert.equal(msgs[2].content.length, 2);
    assert.deepEqual(msgs[2].content.map((c) => c.tool_use_id), ["a", "b"]);
  } finally {
    await srv.close();
  }
});

test("Anthropic : événement error dans le flux", async () => {
  const srv = await listen(async (req, res) => {
    await readBody(req);
    const s = sse(res);
    s.send({ type: "error", error: { type: "overloaded_error", message: "Surcharge" } }, "error");
    s.end();
  });
  try {
    await assert.rejects(() => chat({ provider: { type: "anthropic", baseUrl: srv.url }, model: "m", messages: [{ role: "user", content: "x" }] }), /Surcharge/);
  } finally {
    await srv.close();
  }
});

// ---- Historique -------------------------------------------------------------------

test("normalizeHistory : réponses d'outils manquantes ajoutées, orphelins et messages vides retirés", () => {
  const out = normalizeHistory([
    { role: "tool", toolCallId: "zzz", content: "orphelin" },
    { role: "user", content: "q" },
    { role: "assistant", content: "", toolCalls: [{ id: "1", name: "f", arguments: {} }, { id: "2", name: "f", arguments: {} }] },
    { role: "tool", toolCallId: "1", content: "r1" },
    { role: "assistant", content: "" },
    { role: "user", content: "suite" },
  ]);
  assert.deepEqual(out.map((m) => m.role + (m.toolCallId ? ":" + m.toolCallId : "")), ["user", "assistant", "tool:1", "tool:2", "user"]);
  assert.equal(out[3].isError, true);
});

test("describeError : TypeError réseau et 403 local (Ollama)", () => {
  assert.match(describeError(new TypeError("NetworkError when attempting to fetch resource.")), /Connexion impossible/);
  const e = new LLMError("HTTP 403 Forbidden : ", { status: 403 });
  assert.match(describeError(e, { baseUrl: "http://localhost:11434/v1" }), /OLLAMA_ORIGINS/);
  assert.doesNotMatch(describeError(e, { baseUrl: "https://api.example.com/v1" }), /OLLAMA/);
});

test("HTTP 429 : LLMError.status/retryAfterMs (Retry-After en secondes ou en date), message avec conseil", async () => {
  assert.equal(parseRetryAfter("120"), 120000);
  assert.equal(parseRetryAfter("1.5"), 1500);
  assert.equal(parseRetryAfter(new Date(10_000).toUTCString(), 4000), 6000);
  assert.equal(parseRetryAfter(new Date(1000).toUTCString(), 5000), 0);
  assert.equal(parseRetryAfter("n'importe quoi"), undefined);
  assert.equal(parseRetryAfter(null), undefined);

  const srv = await listen(async (req, res) => {
    await readBody(req);
    res.writeHead(429, { "Content-Type": "application/json", "Retry-After": "7" });
    res.end(JSON.stringify({ error: { message: "Too many requests" } }));
  });
  try {
    const provider = { type: "openai", baseUrl: srv.url + "/v1", token: "t" };
    const err = await chat({ provider, model: "m", messages: [{ role: "user", content: "x" }] }).catch((e) => e);
    assert.ok(err instanceof LLMError);
    assert.equal(err.status, 429);
    assert.equal(err.retryAfterMs, 7000);
    assert.match(describeError(err, provider), /429.*Too many requests.*patientez/s);
  } finally {
    await srv.close();
  }
});

test("nature des modèles : métadonnées de l'API (type Albert/HF, capabilities Mistral) puis nom ; chat jamais choisi par défaut", async () => {
  const { modelKind, kindOf, chatModels, embeddingModels, listModelsDetailed } = await import("../lib/llm.js");
  assert.equal(modelKind("x", { type: "text-embeddings-inference" }), "embedding");
  assert.equal(modelKind("x", { type: "text-generation" }), "chat");
  assert.equal(modelKind("x", { type: "image-text-to-text" }), "chat");
  assert.equal(modelKind("x", { type: "automatic-speech-recognition" }), "audio");
  assert.equal(modelKind("x", { type: "text-classification" }), "other");
  assert.equal(modelKind("m", { capabilities: { completion_chat: false } }), "other");
  for (const id of ["BAAI/bge-m3", "text-embedding-3-small", "nomic-embed-text", "multilingual-e5-large", "gte-large", "mistral-embed"]) assert.equal(modelKind(id), "embedding", id);
  for (const id of ["bge-reranker-v2", "omni-moderation-latest"]) assert.equal(modelKind(id), "other", id);
  for (const id of ["whisper-large-v3", "tts-1"]) assert.equal(modelKind(id), "audio", id);
  for (const id of ["gpt-4o", "llama-3.3-70b-instruct", "mistral-large-latest", "claude-sonnet-4", "qwen2.5:7b", "gemma-3-27b-it", "deepseek-r1"]) assert.equal(modelKind(id), "chat", id);

  const srv = await listen(async (req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ data: [
      { id: "bge-m3", type: "text-embeddings-inference" },
      { id: "whisper", type: "automatic-speech-recognition" },
      { id: "llama-70b", type: "text-generation" },
      { id: "mixtral", type: "text-generation" },
    ] }));
  });
  try {
    const p = { type: "openai", baseUrl: srv.url + "/v1", token: "t" };
    const d = await listModelsDetailed(p);
    assert.deepEqual(d, [{ id: "bge-m3", kind: "embedding" }, { id: "llama-70b", kind: "chat" }, { id: "mixtral", kind: "chat" }, { id: "whisper", kind: "audio" }]);
    const stored = { ...p, models: d.map((m) => m.id), modelKinds: Object.fromEntries(d.map((m) => [m.id, m.kind])) };
    assert.deepEqual(chatModels(stored), ["llama-70b", "mixtral"]);
    assert.deepEqual(embeddingModels(stored), ["bge-m3"]);
    assert.equal(kindOf(stored, "bge-m3"), "embedding");
  } finally {
    await srv.close();
  }
  // message dédié pour l'erreur de la passerelle
  const err = new LLMError("HTTP 422 : Model has wrong type. Expected: text-generation. Actual: text-embeddings-inference.", { status: 422 });
  assert.match(describeError(err, {}), /pas un modèle de génération de texte.*Paramètres → RAG/);
});
