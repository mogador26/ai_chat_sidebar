// Aides de test : serveurs HTTP simulés.
import http from "node:http";

export function listen(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        server,
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => (server.closeAllConnections?.(), server.close(r))),
      });
    });
  });
}

export async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const s = Buffer.concat(chunks).toString("utf8");
  try {
    return s ? JSON.parse(s) : null;
  } catch {
    return s;
  }
}

export function sse(res, status = 200, headers = {}) {
  res.writeHead(status, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", ...headers });
  return {
    send: (data, event) => res.write((event ? `event: ${event}\n` : "") + `data: ${typeof data === "string" ? data : JSON.stringify(data)}\n\n`),
    end: () => res.end(),
  };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function streamFrom(chunks) {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(c) {
      for (const ch of chunks) c.enqueue(typeof ch === "string" ? enc.encode(ch) : ch);
      c.close();
    },
  });
}
