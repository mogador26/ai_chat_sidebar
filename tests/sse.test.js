import test from "node:test";
import assert from "node:assert/strict";
import { parseSSE } from "../lib/sse.js";
import { streamFrom } from "./helpers.js";

async function collect(body) {
  const out = [];
  for await (const ev of parseSSE(body)) out.push(ev);
  return out;
}

const RAW = "event: a\ndata: un\ndata: deux\n\n: commentaire\ndata: é-ü\r\n\r\nid: 7\ndata: fin\n\n";

test("parseSSE : événements, data multi-lignes, commentaires, CRLF", async () => {
  const evs = await collect(streamFrom([RAW]));
  assert.deepEqual(
    evs.map((e) => [e.event, e.data]),
    [
      ["a", "un\ndeux"],
      ["message", "é-ü"],
      ["message", "fin"],
    ]
  );
  assert.equal(evs[2].id, "7");
});

test("parseSSE : résultat identique quel que soit le découpage en octets", async () => {
  const bytes = new TextEncoder().encode(RAW);
  const ref = await collect(streamFrom([bytes]));
  for (const size of [1, 2, 3, 5, 7, 11]) {
    const chunks = [];
    for (let i = 0; i < bytes.length; i += size) chunks.push(bytes.slice(i, i + size));
    const got = await collect(streamFrom(chunks));
    assert.deepEqual(got, ref, `découpage ${size}`);
  }
});

test("parseSSE : CR seul et CR/LF coupés entre deux chunks", async () => {
  const evs = await collect(streamFrom(["data: a\r", "\n\r", "\ndata: b\r\r"]));
  assert.deepEqual(evs.map((e) => e.data), ["a", "b"]);
});

test("parseSSE : dernier événement sans ligne vide finale", async () => {
  const evs = await collect(streamFrom(["data: x\n\ndata: y"]));
  assert.deepEqual(evs.map((e) => e.data), ["x", "y"]);
});
