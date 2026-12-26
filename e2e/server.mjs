// Serveur des tests de bout en bout : sert les fichiers de l'extension et simule une API LLM compatible OpenAI.
//   GET  /sidebar/…, /options/…, /welcome/…, /lib/…      fichiers de l'extension (lecture seule, rien d'autre)
//   GET  /mock/v1/models                      liste de modèles (dont un modèle d'embeddings, à exclure du chat)
//   POST /mock/v1/chat/completions            réponse en flux SSE ; le contenu dépend du dernier message
//   GET  /mock/_requests  ·  POST /mock/_reset  journal des requêtes reçues (assertions des tests)
//   GET  /mock/page.html                      page web ordinaire (lecture de page par l'extension, tests Firefox)
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const PORT = Number(process.env.E2E_PORT || 4173);
const SERVED = /^\/(sidebar|options|welcome|lib|icons|vendor|content)\//;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".json": "application/json" };

let requests = [];

const answers = {
  xss: '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>[clic](javascript:window.__xss=3) **texte sûr**',
  table: "Comparatif des pièces :\n\n| Pièce | Prix |\n|---|---|\n| Plaquettes | 42,50 |\n| Disques | 1 200 |\n\nLes plaquettes se changent tous les 20 000 km [1]. Pensez aussi à vérifier le liquide de frein chaque année.",
  default: "Bonjour ! Voici une liste :\n\n- **premier** point\n- second point\n\n```js\nconsole.log(42);\n```",
};

function sse(res, text, usage) {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
  const send = (o) => res.write(`data: ${typeof o === "string" ? o : JSON.stringify(o)}\n\n`);
  for (const part of text.match(/[\s\S]{1,12}/g) ?? []) send({ choices: [{ delta: { content: part } }] });
  send({ choices: [{ delta: {}, finish_reason: "stop" }] });
  send({ choices: [], usage });
  send("[DONE]");
  res.end();
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  let body = "";
  for await (const c of req) body += c;
  try {
    if (url.pathname === "/mock/_requests") return json(res, requests);
    if (url.pathname === "/mock/_reset") return (requests = []), json(res, { ok: true });
    if (url.pathname === "/mock/page.html") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(
        `<!doctype html><html lang="fr"><head><title>Guide des freins</title></head><body><nav>Accueil · Boutique</nav>` +
          `<article><h1>Entretien des freins</h1><p>${"Les plaquettes de frein s'usent avec le temps : contrôle tous les 20 000 km. ".repeat(12)}</p></article>` +
          `<form><input type="password" value="motdepasse-secret"></form><p id="sel">Passage sélectionné.</p></body></html>`
      );
    }
    if (url.pathname.startsWith("/mock/v1/")) {
      requests.push({ method: req.method, path: url.pathname, auth: req.headers.authorization ?? null, body: body ? JSON.parse(body) : null });
      if (req.headers.authorization !== "Bearer sk-e2e-secret-123") return json(res, { error: { message: "Clé invalide" } }, 401);
      if (url.pathname === "/mock/v1/models") {
        return json(res, { data: [{ id: "bge-m3", type: "text-embeddings-inference" }, { id: "llama-3.3-70b", type: "text-generation" }, { id: "mistral-small", type: "text-generation" }] });
      }
      if (url.pathname === "/mock/v1/chat/completions") {
        const last = JSON.parse(body).messages.filter((m) => m.role === "user").at(-1)?.content ?? "";
        return sse(res, /xss/i.test(last) ? answers.xss : /tableau/i.test(last) ? answers.table : answers.default, { prompt_tokens: 12, completion_tokens: 480 });
      }
      return json(res, { error: { message: "inconnu" } }, 404);
    }
    if (!SERVED.test(url.pathname)) return notFound(res);
    const file = normalize(join(ROOT, url.pathname));
    if (!file.startsWith(ROOT)) return notFound(res);
    const data = await readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    notFound(res);
  }
});

function json(res, o, status = 200) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(o));
}
function notFound(res) {
  res.writeHead(404);
  res.end();
}

server.listen(PORT, "127.0.0.1", () => console.log(`Serveur e2e : http://localhost:${PORT}`));
