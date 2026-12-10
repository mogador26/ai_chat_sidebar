// Client WebDriver minimal (protocole W3C + extensions « moz: » de geckodriver), sans dépendance :
// assez pour installer l'extension dans un vrai Firefox et piloter ses pages.
import { spawn, execFileSync } from "node:child_process";
import net from "node:net";

const ELEMENT = "element-6066-11e4-a52e-4f735466cecf";

async function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on("error", reject);
  });
}

export async function startGeckodriver(bin = process.env.GECKODRIVER || "geckodriver") {
  const port = await freePort();
  // --allow-system-access : depuis Firefox 138, WebDriver ne pilote les pages moz-extension:// (contexte
  // « privilégié ») qu'avec cette option.
  const proc = spawn(bin, ["--port", String(port), "--log", "error", "--allow-system-access"],{ stdio: ["ignore", "inherit", "inherit"] });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${base}/status`)).ok) return { base, stop: () => proc.kill() };
    } catch {
      /* pas encore prêt */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  proc.kill();
  throw new Error("geckodriver ne démarre pas");
}

export class Session {
  constructor(base, id) {
    this.base = base;
    this.id = id;
  }

  static async create(base, { binary, prefs = {}, headless = true } = {}) {
    const firefoxOptions = { prefs, args: headless ? ["-headless"] : [] };
    if (binary) firefoxOptions.binary = binary;
    const r = await cmd(base, "POST", "/session", { capabilities: { alwaysMatch: { browserName: "firefox", "moz:firefoxOptions": firefoxOptions } } });
    return new Session(base, r.sessionId);
  }

  send(method, path, body) {
    return cmd(this.base, method, `/session/${this.id}${path}`, body);
  }
  installAddon(path) {
    return this.send("POST", "/moz/addon/install", { path, temporary: true });
  }
  goto(url) {
    return this.send("POST", "/url", { url });
  }
  title() {
    return this.send("GET", "/title");
  }
  handles() {
    return this.send("GET", "/window/handles");
  }
  switchTo(handle) {
    return this.send("POST", "/window", { handle });
  }
  newTab() {
    return this.send("POST", "/window/new", { type: "tab" }).then((r) => r.handle);
  }
  currentUrl() {
    return this.send("GET", "/url");
  }
  async find(css) {
    const r = await this.send("POST", "/element", { using: "css selector", value: css });
    return r[ELEMENT];
  }
  async findAll(css) {
    return (await this.send("POST", "/elements", { using: "css selector", value: css })).map((e) => e[ELEMENT]);
  }
  click(el) {
    return this.send("POST", `/element/${el}/click`, {});
  }
  type(el, text) {
    return this.send("POST", `/element/${el}/value`, { text });
  }
  text(el) {
    return this.send("GET", `/element/${el}/text`);
  }
  /** Exécute un script asynchrone dans la page : `args` puis le rappel de fin en dernier argument. */
  run(fnBody, ...args) {
    return this.send("POST", "/execute/async", { script: `const done = arguments[arguments.length - 1]; (async (...a) => { ${fnBody} })(...[...arguments].slice(0, -1)).then(done, (e) => done({ __error: String(e && e.message || e) }));`, args }).then((r) => {
      if (r && r.__error) throw new Error(r.__error);
      return r;
    });
  }
  /** Attend qu'une condition (script renvoyant une valeur vraie) soit remplie. */
  async waitFor(fnBody, { timeout = 15000, label = "condition" } = {}, ...args) {
    const t0 = Date.now();
    let last;
    for (;;) {
      try {
        last = await this.run(fnBody, ...args);
        if (last) return last;
      } catch (e) {
        last = e.message;
      }
      if (Date.now() - t0 > timeout) throw new Error(`délai dépassé : ${label} (dernier résultat : ${JSON.stringify(last)})`);
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  close() {
    return cmd(this.base, "DELETE", `/session/${this.id}`).catch(() => {});
  }
}

async function cmd(base, method, path, body) {
  const res = await fetch(base + path, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`WebDriver ${method} ${path} : ${json?.value?.error ?? res.status} — ${json?.value?.message ?? ""}`);
  return json.value;
}
