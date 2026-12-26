// Page de paramètres : fournisseurs IA (URL + token), serveurs MCP, RAG, réglages généraux.
import { newPrompt, newAssistant, isLocalUrl, promptVariables } from "../lib/assistants.js";
import { compileTerms } from "../lib/redact.js";
import { discoverResource, login as oauthLogin } from "../lib/oauth.js";
import { summarizeLog, logToCsv } from "../lib/energylog.js";
import { formatWh, formatG, analogies } from "../lib/energy.js";
import { download } from "../lib/history.js";
import { encryptBackup, decryptBackup, describeBackup, MIN_PASSPHRASE } from "../lib/backup.js";
import { PARTS, collectBackup, restoreBackup } from "../lib/backupdata.js";
import { el, clear } from "../lib/dom.js";
import * as store from "../lib/storage.js";
import { listModelsDetailed, embed, describeError, kindOf, chatModels, embeddingModels } from "../lib/llm.js";
import { McpClient } from "../lib/mcp.js";
import { ToolRegistry } from "../lib/tools.js";
import * as ragdb from "../lib/ragdb.js";
import { createServices } from "../lib/services.js";
import { isSqliteBuffer, readChromaSqlite, parseChromaJson, chromaToDocuments } from "../lib/chroma.js";
import { isExtractable } from "../lib/docextract.js";
import { readFileText, READABLE_ACCEPT, selectFolderFiles } from "../lib/fileread.js";
import { ZONES, ENERGY_METHODS } from "../lib/energy.js";
import { maskSecret } from "../lib/vault.js";
import { webSearch, WEB_ENGINES, webOrigins } from "../lib/web.js";
import { isRefreshable, checkPage, replacePage, changeLabel } from "../lib/pagerefresh.js";
import { describeRules, providerBlock } from "../lib/policy.js";
import { cleanPrices, formatEur } from "../lib/cost.js";
import { sendLogToCsv, outcomeLabel } from "../lib/sendlog.js";
import { originPattern, isInsecureRemote, parseHeaderLines, headersToText, withTimeout } from "../lib/util.js";

const api = globalThis.browser ?? globalThis.chrome;

// ---- Aides --------------------------------------------------------------------------------------------

const PRESETS = [
  { id: "openai", label: "OpenAI", name: "OpenAI", type: "openai", baseUrl: "https://api.openai.com/v1" },
  { id: "anthropic", label: "Anthropic", name: "Anthropic", type: "anthropic", baseUrl: "https://api.anthropic.com" },
  { id: "mistral", label: "Mistral AI", name: "Mistral", type: "openai", baseUrl: "https://api.mistral.ai/v1" },
  { id: "groq", label: "Groq", name: "Groq", type: "openai", baseUrl: "https://api.groq.com/openai/v1" },
  { id: "openrouter", label: "OpenRouter", name: "OpenRouter", type: "openai", baseUrl: "https://openrouter.ai/api/v1" },
  { id: "albert", label: "Albert API (DINUM, État français)", name: "Albert", type: "openai", baseUrl: "https://albert.api.etalab.gouv.fr/v1" },
  { id: "mirai", label: "MirAI API (ministère de l'Intérieur)", name: "MirAI", type: "openai", baseUrl: "https://api.mirai.interieur.gouv.fr/v1" },
  { id: "gemini", label: "Google Gemini (API compatible OpenAI)", name: "Gemini", type: "openai", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai" },
  { id: "ollama", label: "Ollama (local)", name: "Ollama", type: "openai", baseUrl: "http://localhost:11434/v1" },
  { id: "lmstudio", label: "LM Studio (local)", name: "LM Studio", type: "openai", baseUrl: "http://localhost:1234/v1" },
];

/** À appeler SYNCHRONIQUEMENT depuis un gestionnaire de clic (Firefox exige un geste utilisateur). */
function requestHost(url) {
  if (!api?.permissions?.request) return Promise.resolve(true);
  try {
    return Promise.resolve(api.permissions.request({ origins: [originPattern(url)] })).catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
}
async function hasHost(url) {
  if (!api?.permissions?.contains) return true;
  try {
    return await api.permissions.contains({ origins: [originPattern(url)] });
  } catch {
    return false;
  }
}

function checkUrl(value) {
  const s = String(value || "").trim();
  if (!s) return { error: "L'URL est obligatoire." };
  let u;
  try {
    u = new URL(s);
  } catch {
    return { error: "URL invalide (exemple : https://api.exemple.com/v1)." };
  }
  if (!["http:", "https:"].includes(u.protocol)) return { error: "Seules les URLs http(s) sont acceptées." };
  return { url: s };
}
function checkSecret(value) {
  const s = String(value || "").trim();
  if (/[\r\n\0]/.test(s)) return { error: "Le token contient un retour à la ligne ou un caractère invalide." };
  return { token: s };
}
function checkHeaders(text) {
  const headers = parseHeaderLines(text);
  const lines = String(text || "").split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#"));
  if (lines.length !== Object.keys(headers).length) return { error: "En-têtes : une ligne n'est pas au format « Nom: valeur »." };
  return { headers };
}

const field = (label, input, hint, cls = "") =>
  el("label", { class: `field ${cls}` }, el("span", { class: "label" }, label), input, hint ? el("span", { class: "hint" }, hint) : null);

function secretInput(value, placeholder = "") {
  const input = el("input", { type: "password", value: value || "", placeholder, autocomplete: "new-password", spellcheck: false });
  const btn = el(
    "button",
    {
      class: "btn small",
      type: "button",
      onclick: () => {
        input.type = input.type === "password" ? "text" : "password";
        btn.textContent = input.type === "password" ? "Afficher" : "Masquer";
      },
    },
    "Afficher"
  );
  return { input, row: el("div", { class: "secret" }, input, btn) };
}

let vaultLockedNow = false; // mis à jour à chaque affichage d'onglet

/** « token : sk-p…a1b2 [Afficher] [Copier] » : la clé reste masquée tant qu'on ne demande pas à la voir. */
function tokenInfo(token) {
  if (vaultLockedNow) return el("span", { class: "token-info" }, " · token : 🔒 verrouillé");
  if (!token) return el("span", { class: "token-info" }, " · token : aucun");
  const val = el("code", { class: "token-value" }, maskSecret(token));
  let shown = false;
  const toggle = el(
    "button",
    {
      class: "btn small link",
      type: "button",
      title: "Afficher la clé en clair",
      onclick: () => {
        shown = !shown;
        val.textContent = shown ? token : maskSecret(token);
        toggle.textContent = shown ? "Masquer" : "Afficher";
      },
    },
    "Afficher"
  );
  const copy = el(
    "button",
    {
      class: "btn small link",
      type: "button",
      title: "Copier la clé dans le presse-papiers",
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(token);
          copy.textContent = "Copiée";
        } catch {
          copy.textContent = "Échec";
        }
        setTimeout(() => (copy.textContent = "Copier"), 1500);
      },
    },
    "Copier"
  );
  return el("span", { class: "token-info" }, " · token : ", val, " ", toggle, copy);
}

function flashBox() {
  const n = el("div", { class: "flash", hidden: true, role: "status" });
  n.set = (text, kind = "ok") => {
    n.className = `flash ${kind}`;
    n.textContent = text;
    n.hidden = !text;
  };
  return n;
}

const check = (label, checked) => {
  const input = el("input", { type: "checkbox", checked: !!checked });
  return { input, row: el("label", { class: "check" }, input, el("span", {}, label)) };
};

const confirmButton = (label, confirmLabel, onConfirm, cls = "btn danger small") => {
  const b = el("button", { class: cls, type: "button" }, label);
  let armed = false;
  b.addEventListener("click", () => {
    if (!armed) {
      armed = true;
      b.textContent = confirmLabel;
      setTimeout(() => {
        armed = false;
        b.textContent = label;
      }, 4000);
      return;
    }
    onConfirm();
  });
  return b;
};

function listWithForm({ items, addLabel, newItem, renderCard, buildForm, empty }) {
  const cards = el("div", { class: "cards" });
  const host = el("div");
  const close = () => clear(host);
  const open = (item, isNew) => {
    const showForm = (form) => {
      clear(host).append(form);
      host.scrollIntoView?.({ block: "nearest" });
    };
    const f = buildForm(structuredClone(item), isNew, close);
    if (f instanceof Promise) f.then(showForm);
    else showForm(f);
  };
  if (!items.length && empty) cards.append(el("p", { class: "muted" }, empty));
  for (const it of items) cards.append(renderCard(it, () => open(it, false)));
  return el("div", {}, cards, el("div", { class: "row" }, el("button", { class: "btn primary", type: "button", onclick: () => open(newItem(), true) }, addLabel)), host);
}

// ---- Application -----------------------------------------------------------------------------------------

export async function init() {
  const root = document.getElementById("app");
  const tabs = document.getElementById("tabs");
  const services = createServices();
  let current = "providers";
  let selectedCollection = null;
  let notice = null; // message affiché en haut de l'onglet après une action

  const rerender = () => show(current);
  const setNotice = (text, kind = "ok") => (notice = text ? { text, kind } : null);

  const DEFAULT_TITLE = "AI Chat";
  function applyTitle(title) {
    const t = String(title || "").trim() || DEFAULT_TITLE;
    document.title = `${t} — Paramètres`;
    const h1 = document.querySelector("#top h1");
    if (h1) h1.replaceChildren(t + " ", el("span", { class: "muted" }, "Paramètres"));
  }

  // Bannière affichée sur tous les onglets quand le mot de passe principal n'a pas été saisi.
  function lockBanner() {
    const msg = flashBox();
    const pwd = el("input", { type: "password", placeholder: "Mot de passe principal", autocomplete: "current-password" });
    const go = async () => {
      if (!pwd.value) return;
      msg.set("Vérification…", "ok");
      if (await store.unlockVault(pwd.value)) {
        await store.migrateSecrets().catch(() => {}); // données au repos d'une version antérieure (feature 031)
        setNotice("Clés API, conversations et base documentaire déverrouillées pour cette session du navigateur.");
        rerender();
      } else msg.set("Mot de passe incorrect.", "error");
    };
    pwd.addEventListener("keydown", (e) => e.key === "Enter" && go());
    const reset = el("button", { class: "btn small danger", type: "button" }, "Mot de passe oublié : effacer les clés");
    let armed = false;
    reset.addEventListener("click", async () => {
      if (!armed) {
        armed = true;
        reset.textContent = "Confirmer : clés API, conversations et documents chiffrés seront effacés";
        return;
      }
      await store.resetVault();
      setNotice("Clés API effacées, ainsi que les conversations et documents chiffrés par l'ancien mot de passe. Ressaisissez les clés dans chaque fournisseur, serveur MCP ou service RAG.", "warn");
      rerender();
    });
    return el(
      "div",
      { class: "card lock-banner" },
      el("strong", {}, "🔒 Clés API verrouillées"),
      el("p", { class: "hint" }, "Elles sont protégées par votre mot de passe principal, comme vos conversations et votre base documentaire. Saisissez-le pour les utiliser et les modifier (une fois par session du navigateur)."),
      el("div", { class: "row" }, pwd, el("button", { class: "btn primary", type: "button", onclick: go }, "Déverrouiller"), reset),
      msg
    );
  }

  /** Bandeau « réglages gérés par votre organisation » (stratégies d'entreprise Firefox, feature 035). */
  function policyBanner(policy) {
    const rules = describeRules(policy.rules);
    return el(
      "div",
      { class: "card policy-banner", role: "note", "aria-label": "Réglages gérés par votre organisation" },
      el("strong", {}, "🏢 Réglages gérés par votre organisation"),
      policy.rules.message ? el("p", {}, policy.rules.message) : null,
      rules.length ? el("ul", {}, ...rules.map((r) => el("li", {}, r))) : null,
      policy.errors.length ? el("p", { class: "hint" }, `Valeurs ignorées dans la stratégie : ${policy.errors.join(" ; ")}.`) : null,
      el("p", { class: "hint" }, "Ces règles viennent des stratégies d'entreprise de Firefox (about:policies) et l'emportent sur vos réglages.")
    );
  }
  const LOCK = "🔒 imposé par votre organisation";

  async function show(tab) {
    current = tab;
    for (const b of tabs.querySelectorAll("button")) b.setAttribute("aria-selected", String(b.dataset.tab === tab));
    if (location.hash !== `#${tab}`) history.replaceState(null, "", `#${tab}`);
    const view = el("div");
    clear(root).append(view);
    const cfg0 = await store.loadConfig();
    applyTitle(cfg0.settings.appTitle);
    vaultLockedNow = cfg0.vaultLocked;
    if (cfg0.vaultLocked) view.append(lockBanner());
    if (cfg0.policy) view.append(policyBanner(cfg0.policy)); // feature 035
    if (cfg0.vaultBroken) {
      const f = flashBox();
      f.set("Certaines clés API n'ont pas pu être déchiffrées (clé de chiffrement du navigateur perdue ?) : ressaisissez-les dans les fournisseurs, serveurs MCP et services RAG concernés.", "warn");
      view.append(f);
    }
    await RENDER[tab](view);
    if (notice) {
      const f = flashBox();
      f.set(notice.text, notice.kind);
      view.prepend(f);
      notice = null;
    }
  }
  tabs.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tab]");
    if (b) show(b.dataset.tab);
  });

  // ======================= Fournisseurs IA =======================

  async function renderProviders(view) {
    const cfg = await store.loadConfig();
    view.append(
      el("h2", {}, "Fournisseurs IA"),
      el("p", { class: "lead" }, "Renseignez l'URL de l'API et le token de chaque fournisseur. Vos messages ne sont envoyés qu'aux URLs configurées ici."),
      listWithForm({
        items: cfg.providers,
        addLabel: "+ Ajouter un fournisseur",
        empty: "Aucun fournisseur. Ajoutez-en un pour commencer à discuter.",
        newItem: () => store.newProvider(),
        renderCard: (p, edit) => providerCard(p, cfg, edit),
        buildForm: (draft, isNew, close) => providerForm(draft, isNew, cfg, close),
      })
    );
  }

  function providerCard(p, cfg, edit) {
    const access = el("span", { class: "badge" }, "accès : …");
    hasHost(p.baseUrl).then((ok) => {
      access.className = `badge ${ok ? "ok" : "warn"}`;
      access.textContent = ok ? "accès réseau autorisé" : "accès réseau à autoriser";
    });
    const isDefault = cfg.settings.activeProviderId === p.id;
    return el(
      "div",
      { class: `card${p.enabled === false ? " off" : ""}`, dataset: { id: p.id } },
      el(
        "div",
        { class: "card-head" },
        el("span", { class: "title" }, p.name || p.baseUrl),
        el("span", { class: "badge" }, p.type === "anthropic" ? "Anthropic" : "compatible OpenAI"),
        isDefault ? el("span", { class: "badge ok" }, "par défaut") : null,
        p.enabled === false ? el("span", { class: "badge warn" }, "désactivé") : null,
        p.managed ? el("span", { class: "badge", title: "Fourni par la stratégie de votre organisation : saisissez seulement votre clé" }, "🏢 fourni par votre organisation") : null,
        p.blocked ? el("span", { class: "badge error", title: p.blocked }, "⛔ bloqué par votre organisation") : null,
        cleanPrices(p.prices).length ? el("span", { class: "badge", title: cleanPrices(p.prices).map((x) => `${x.model} : ${x.in} € / ${x.out} € par million de tokens`).join("\n") }, "💶 tarifs") : null,
        el("span", { class: "grow" }),
        access
      ),
      el("p", { class: "url" }, p.baseUrl, tokenInfo(p.token), p.defaultModel ? ` · modèle : ${p.defaultModel}` : ""),
      el(
        "div",
        { class: "card-actions" },
        el("button", { class: "btn small", type: "button", onclick: edit }, "Modifier"),
        isDefault
          ? null
          : el("button", { class: "btn small", type: "button", onclick: async () => (await store.saveSettings({ activeProviderId: p.id }), rerender()) }, "Utiliser par défaut"),
        el(
          "button",
          {
            class: "btn small",
            type: "button",
            onclick: () => {
              const perm = requestHost(p.baseUrl); // 1er appel, synchrone
              perm.then(async (ok) => (setNotice(ok ? "Accès réseau autorisé." : "Accès refusé.", ok ? "ok" : "warn"), rerender()));
            },
          },
          "Autoriser l'accès réseau"
        ),
        p.managed ? null : confirmButton("Supprimer", "Confirmer la suppression", async () => {
          const c = await store.loadConfig();
          const rest = c.providers.filter((x) => x.id !== p.id);
          await store.saveProviders(rest);
          if (c.settings.activeProviderId === p.id) await store.saveSettings({ activeProviderId: rest[0]?.id ?? null });
          setNotice(`« ${p.name || p.baseUrl} » supprimé.`);
          rerender();
        })
      )
    );
  }

  function providerForm(draft, isNew, cfg, close) {
    const dlId = `models-${draft.id}`;
    const preset = el("select", {}, el("option", { value: "" }, "Personnalisé"), ...PRESETS.map((p) => el("option", { value: p.id }, p.label)));
    const name = el("input", { type: "text", value: draft.name, placeholder: "Mon fournisseur" });
    const type = el("select", {}, el("option", { value: "openai" }, "Compatible OpenAI"), el("option", { value: "anthropic" }, "Anthropic"));
    type.value = draft.type;
    const url = el("input", { type: "url", value: draft.baseUrl, placeholder: "https://api.openai.com/v1", spellcheck: false });
    const secret = secretInput(draft.token, "sk-…");
    const model = el("input", { type: "text", value: draft.defaultModel, list: dlId, placeholder: "ex. gpt-4o-mini", spellcheck: false, autocomplete: "off" });
    const datalist = el("datalist", { id: dlId }, ...chatModels(draft).map((m) => el("option", { value: m })));
    const headers = el("textarea", { rows: 3, class: "mono", placeholder: "X-Organization: mon-org" });
    headers.value = headersToText(draft.headers);
    const enabled = check("Activé (proposé dans la barre latérale)", draft.enabled !== false);
    if (draft.managed) for (const x of [name, type, url, preset, enabled.input]) x.disabled = true; // fourni par l'organisation (035)
    // Tarifs (feature 040) : € par million de tokens, entrée / sortie ; « * » = tous les modèles
    const priceRows = el("div", { class: "price-rows" });
    const addPriceRow = (p = { model: "*", in: "", out: "" }) => {
      const n = priceRows.children.length + 1;
      const m = el("input", { type: "text", value: p.model ?? "", list: dlId, "aria-label": `Modèle, ligne ${n} (* = tous)`, placeholder: "* = tous les modèles", spellcheck: false, disabled: !!draft.managed && !!draft.prices });
      const i = el("input", { type: "text", inputmode: "decimal", value: p.in ?? "", "aria-label": `Prix en entrée, ligne ${n} (€ par million de tokens)`, placeholder: "entrée", disabled: m.disabled });
      const o = el("input", { type: "text", inputmode: "decimal", value: p.out ?? "", "aria-label": `Prix en sortie, ligne ${n} (€ par million de tokens)`, placeholder: "sortie", disabled: m.disabled });
      const row = el("div", { class: "price-row" }, m, i, o, m.disabled ? null : el("button", { class: "btn small", type: "button", "aria-label": `Retirer la ligne de tarif ${n}`, onclick: () => row.remove() }, "✕"));
      priceRows.append(row);
    };
    for (const p of draft.prices ?? []) addPriceRow(p);
    const pricesField = el(
      "div",
      { class: "field span2" },
      el("span", { class: "label" }, "Tarifs (€ par million de tokens)"),
      priceRows,
      draft.managed && draft.prices ? el("span", { class: "hint" }, LOCK) : el("button", { class: "btn small", type: "button", onclick: () => addPriceRow() }, "+ Ajouter un tarif"),
      el("span", { class: "hint" }, "Facultatif : modèle (ou * pour tous), prix en entrée et en sortie, d'après la grille du fournisseur. Le coût de chaque réponse s'affiche alors sous la réponse et dans Paramètres → Énergie.")
    );
    const readPrices = () => [...priceRows.querySelectorAll(".price-row")].map((r) => {
      const [m, i, o] = r.querySelectorAll("input");
      return { model: m.value.trim() || "*", in: i.value.trim(), out: o.value.trim() };
    });
    const msg = flashBox();
    const insecure = el("div", { class: "flash warn", hidden: true }, "Cette URL utilise HTTP non chiffré vers un hôte distant : le token circulerait en clair sur le réseau. Préférez HTTPS.");
    const urlHint = el("span", { class: "hint" });

    const syncHints = () => {
      urlHint.textContent =
        type.value === "anthropic"
          ? "Exemple : https://api.anthropic.com — l'extension ajoute /v1/messages et /v1/models."
          : "URL de base, en général terminée par /v1 — l'extension ajoute /chat/completions, /models et /embeddings.";
      insecure.hidden = !isInsecureRemote(url.value.trim());
    };
    let presetName = ""; // dernier nom posé par un préréglage : remplacé tant que l'utilisateur ne l'a pas modifié
    preset.addEventListener("change", () => {
      const p = PRESETS.find((x) => x.id === preset.value);
      if (!p) return;
      type.value = p.type;
      url.value = p.baseUrl;
      if (!name.value.trim() || name.value === presetName) name.value = p.name;
      presetName = p.name;
      syncHints();
    });
    type.addEventListener("change", syncHints);
    url.addEventListener("input", syncHints);
    syncHints();

    const read = () => {
      const u = checkUrl(url.value);
      if (u.error) return { error: u.error };
      const s = checkSecret(secret.input.value);
      if (s.error) return { error: s.error };
      const h = checkHeaders(headers.value);
      if (h.error) return { error: h.error };
      return {
        provider: {
          ...draft,
          name: name.value.trim() || new URL(u.url).hostname,
          type: type.value,
          baseUrl: u.url.replace(/\/+$/, ""),
          token: s.token,
          headers: h.headers,
          defaultModel: model.value.trim(),
          enabled: enabled.input.checked,
          prices: cleanPrices(readPrices()),
        },
      };
    };

    const fillModels = (detailed) => {
      draft.models = detailed.map((m) => m.id);
      draft.modelKinds = Object.fromEntries(detailed.map((m) => [m.id, m.kind]));
      clear(datalist).append(...chatModels(draft).map((m) => el("option", { value: m }))); // seuls les modèles de génération de texte
    };
    model.addEventListener("change", () => {
      const m = model.value.trim();
      if (m && kindOf(draft, m) !== "chat") msg.set("Ce modèle ne semble pas être un modèle de génération de texte (embeddings, reranking, audio…) : il ne fonctionnera pas pour discuter.", "warn");
    });

    const runTest = async (p, perm) => {
      msg.set("Test en cours…", "info");
      const granted = await perm;
      const t = withTimeout(15000);
      try {
        const detailed = await listModelsDetailed(p, { signal: t.signal });
        fillModels(detailed);
        const usable = chatModels(draft);
        if ((!model.value.trim() || kindOf(draft, model.value.trim()) !== "chat") && usable.length) model.value = usable[0];
        const emb = detailed.filter((m) => m.kind === "embedding").length;
        msg.set(`Connexion réussie : ${usable.length} modèle(s) de discussion disponible(s)${emb ? ` (+ ${emb} d'embeddings, à régler dans l'onglet RAG)` : ""}.${granted ? "" : "\nL'accès réseau n'a pas été accordé : certains serveurs refuseront les requêtes."}`, granted ? "ok" : "warn");
      } catch (e) {
        msg.set(describeError(e, p), "error");
      } finally {
        t.dispose();
      }
    };

    const test = el(
      "button",
      {
        class: "btn",
        type: "button",
        onclick: () => {
          const v = read();
          if (v.error) return msg.set(v.error, "error");
          runTest(v.provider, requestHost(v.provider.baseUrl)); // la demande de permission part ici, en synchrone
        },
      },
      "Tester et charger les modèles"
    );

    const save = el(
      "button",
      {
        class: "btn primary",
        type: "button",
        onclick: () => {
          const v = read();
          if (v.error) return msg.set(v.error, "error");
          const why = providerBlock(v.provider, cfg.policy?.rules); // stratégie de l'organisation (035)
          if (why) return msg.set(`Enregistrement refusé : ${why}.`, "error");
          const perm = requestHost(v.provider.baseUrl); // synchrone, avant tout await
          (async () => {
            const granted = await perm;
            const p = { ...v.provider, models: draft.models || [] };
            const c = await store.loadConfig();
            const i = c.providers.findIndex((x) => x.id === p.id);
            if (i === -1) c.providers.push(p);
            else c.providers[i] = p;
            await store.saveProviders(c.providers);
            if (!c.providers.some((x) => x.id === c.settings.activeProviderId)) await store.saveSettings({ activeProviderId: p.id });
            setNotice(`« ${p.name} » enregistré.${granted ? "" : " Attention : l'accès réseau à ce serveur n'a pas été autorisé."}`, granted ? "ok" : "warn");
            rerender();
          })();
        },
      },
      "Enregistrer"
    );

    return el(
      "div",
      { class: "form", dataset: { form: "provider" } },
      el("h3", {}, isNew ? "Nouveau fournisseur" : `Modifier « ${draft.name || draft.baseUrl} »`),
      el(
        "div",
        { class: "grid" },
        isNew ? field("Préréglage", preset, "Préremplit le nom, le type et l'URL.", "span2") : null,
        field("Nom", name),
        field("Type d'API", type),
        el("div", { class: "field span2" }, el("span", { class: "label" }, "URL de base de l'API"), url, urlHint, insecure),
        el("div", { class: "field span2" }, el("span", { class: "label" }, "Token / clé d'API"), secret.row, el("span", { class: "hint" }, "Enregistré chiffré dans le profil Firefox et envoyé uniquement à l'URL ci-dessus. Laissez vide pour un serveur local sans authentification.")),
        field("Modèle par défaut", el("div", {}, model, datalist), "« Tester et charger les modèles » remplit la liste de suggestions."),
        field("En-têtes HTTP supplémentaires", headers, "Optionnel, un par ligne : Nom: valeur."),
        pricesField,
        el("div", { class: "span2" }, enabled.row)
      ),
      msg,
      el("div", { class: "row" }, save, test, el("button", { class: "btn", type: "button", onclick: close }, "Annuler"))
    );
  }

  // ======================= Serveurs MCP =======================

  async function renderMcp(view) {
    const cfg = await store.loadConfig();
    view.append(
      el("h2", {}, "Outils MCP"),
      el("p", { class: "lead" }, "Connectez des serveurs MCP (Model Context Protocol) : leurs outils deviennent disponibles pour le modèle."),
      el("div", { class: "callout" }, "Seuls les serveurs accessibles en HTTP(S) sont supportés : Streamable HTTP, avec repli automatique sur l'ancien transport HTTP+SSE. Une extension de navigateur ne peut pas lancer de processus local : pour un serveur « stdio », exposez-le via un pont HTTP."),
      listWithForm({
        items: cfg.mcpServers,
        addLabel: "+ Ajouter un serveur MCP",
        empty: "Aucun serveur MCP configuré.",
        newItem: () => store.newMcpServer(),
        renderCard: (s, edit) => mcpCard(s, edit),
        buildForm: (draft, isNew, close) => mcpForm(draft, isNew, close),
      })
    );
  }

  function mcpCard(s, edit) {
    return el(
      "div",
      { class: `card${s.enabled === false ? " off" : ""}`, dataset: { id: s.id } },
      el("div", { class: "card-head" }, el("span", { class: "title" }, s.name || s.url), el("span", { class: "badge" }, s.transport === "auto" ? "transport auto" : s.transport), s.oauth?.accessToken ? el("span", { class: "badge ok", title: `Connecté via ${s.oauth.issuer}` }, "OAuth ✓") : null, s.enabled === false ? el("span", { class: "badge warn" }, "désactivé") : null, s.blocked ? el("span", { class: "badge error", title: s.blocked }, "⛔ bloqué par votre organisation") : null),
      el("p", { class: "url" }, s.url, tokenInfo(s.token)),
      el(
        "div",
        { class: "card-actions" },
        el("button", { class: "btn small", type: "button", onclick: edit }, "Modifier"),
        confirmButton("Supprimer", "Confirmer la suppression", async () => {
          const c = await store.loadConfig();
          await store.saveMcpServers(c.mcpServers.filter((x) => x.id !== s.id));
          await store.saveSettings({
            disabledTools: c.settings.disabledTools.filter((k) => !k.startsWith(`mcp:${s.id}:`)),
            approvedTools: c.settings.approvedTools.filter((k) => !k.startsWith(`mcp:${s.id}:`)),
          });
          setNotice(`« ${s.name || s.url} » supprimé.`);
          rerender();
        })
      )
    );
  }

  function mcpForm(draft, isNew, close) {
    const name = el("input", { type: "text", value: draft.name, placeholder: "Mon serveur MCP" });
    const url = el("input", { type: "url", value: draft.url, placeholder: "https://exemple.org/mcp", spellcheck: false });
    const secret = secretInput(draft.token);
    const transport = el("select", {}, el("option", { value: "auto" }, "Automatique (recommandé)"), el("option", { value: "streamable" }, "Streamable HTTP"), el("option", { value: "sse" }, "HTTP + SSE (ancien)"));
    transport.value = draft.transport;
    const headers = el("textarea", { rows: 3, class: "mono", placeholder: "X-Api-Key: …" });
    headers.value = headersToText(draft.headers);
    const enabled = check("Activé", draft.enabled !== false);
    const msg = flashBox();
    const insecure = el("div", { class: "flash warn", hidden: true }, "HTTP non chiffré vers un hôte distant : le token et les données des outils circuleraient en clair.");
    const syncWarn = () => (insecure.hidden = !isInsecureRemote(url.value.trim()));
    url.addEventListener("input", syncWarn);
    syncWarn();

    const read = () => {
      const u = checkUrl(url.value);
      if (u.error) return { error: u.error };
      const s = checkSecret(secret.input.value);
      if (s.error) return { error: s.error };
      const h = checkHeaders(headers.value);
      if (h.error) return { error: h.error };
      return { server: { ...draft, name: name.value.trim() || new URL(u.url).hostname, url: u.url, token: s.token, headers: h.headers, transport: transport.value, enabled: enabled.input.checked } };
    };

    const runTest = async (server, perm) => {
      msg.set("Connexion au serveur…", "info");
      const granted = await perm;
      const client = new McpClient(server);
      const t = withTimeout(25000);
      try {
        const tools = await client.listTools({ signal: t.signal, timeoutMs: 20000 });
        const info = client.serverInfo ? `${client.serverInfo.name ?? "serveur"} ${client.serverInfo.version ?? ""}`.trim() : "serveur";
        msg.set(`Connecté à ${info} (transport : ${client.transport?.kind}). ${tools.length} outil(s) :`, granted ? "ok" : "warn");
        msg.append(
          el("ul", { class: "toollist" }, ...tools.map((x) => el("li", {}, el("strong", {}, x.name), x.description ? el("span", { class: "d" }, ` — ${x.description.slice(0, 140)}`) : null)))
        );
      } catch (e) {
        if (e.status === 401 && !server.token) {
          msg.set("Ce serveur demande une connexion (OAuth).", "warn");
          oauthOffer(server, e.wwwAuthenticate);
        } else msg.set(`Échec : ${e.message || e}${e.status === 401 || e.status === 403 ? "\nVérifiez le token / les en-têtes d'authentification." : ""}`, "error");
      } finally {
        t.dispose();
        client.close().catch(() => {});
      }
    };

    // ---- Connexion OAuth (feature 028) ----
    const oauthBox = el("div", { class: "oauth", "data-form": "oauth" });
    const clientId = el("input", { type: "text", value: draft.oauth?.clientId && !draft.oauth?.registrationEndpoint ? draft.oauth.clientId : "", placeholder: "facultatif : si le service n'accepte pas l'enregistrement automatique", spellcheck: false, autocomplete: "off" });
    const saveServer = async (server) => {
      const c = await store.loadConfig();
      const i = c.mcpServers.findIndex((x) => x.id === server.id);
      if (i === -1) c.mcpServers.push(server);
      else c.mcpServers[i] = server;
      await store.saveMcpServers(c.mcpServers);
    };
    const paintOAuth = () => {
      clear(oauthBox);
      if (!draft.oauth?.accessToken) return;
      oauthBox.append(
        el("p", { class: "flash ok" }, `Connecté via ${draft.oauth.issuer}${draft.oauth.expiresAt ? ` — jeton renouvelé automatiquement (expire le ${new Date(draft.oauth.expiresAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })})` : ""}.`),
        el(
          "button",
          {
            class: "btn small",
            type: "button",
            onclick: async () => {
              draft.oauth = null;
              const v = read();
              if (!v.error) await saveServer({ ...v.server, oauth: null });
              paintOAuth();
              setNotice("Déconnecté : les jetons OAuth ont été effacés.");
            },
          },
          "Se déconnecter"
        )
      );
    };
    /** Après un refus 401 : service de connexion détecté, bouton « Se connecter ». */
    async function oauthOffer(server, wwwAuthenticate) {
      clear(oauthBox).append(el("p", { class: "hint" }, "Recherche du service de connexion…"));
      let info;
      try {
        info = await discoverResource(server.url, { wwwAuthenticate });
      } catch (e) {
        return clear(oauthBox).append(el("p", { class: "flash error" }, `Service de connexion introuvable : ${e.message}`));
      }
      const go = el("button", { class: "btn primary", type: "button" }, "Se connecter");
      go.addEventListener("click", () => {
        // Dans le clic : accès au serveur d'autorisation (la fenêtre de connexion utilise la permission identity)
        const perm = api?.permissions?.request ? Promise.resolve(api.permissions.request({ origins: [originPattern(info.issuer)] })).catch(() => false) : Promise.resolve(true);
        go.disabled = true;
        perm.then(async (ok) => {
          if (ok === false) {
            go.disabled = false;
            return msg.set("Accès au service de connexion refusé : connexion impossible.", "error");
          }
          msg.set("Connexion en cours : terminez-la dans la fenêtre du service…", "info");
          try {
            const oauth = await oauthLogin({
              mcpUrl: server.url,
              resourceInfo: info,
              clientId: clientId.value.trim(),
              redirectUri: api.identity.getRedirectURL(),
              launch: (url) => api.identity.launchWebAuthFlow({ url, interactive: true }),
            });
            draft.oauth = oauth;
            const v = read();
            await saveServer({ ...(v.server ?? server), oauth });
            paintOAuth();
            runTest({ ...(v.server ?? server), oauth }, Promise.resolve(true));
          } catch (e) {
            go.disabled = false;
            msg.set(`Connexion impossible : ${e.message || e}`, "error");
          }
        });
      });
      clear(oauthBox).append(
        el("p", {}, `Service de connexion : ${info.issuer}`),
        field("Identifiant client", clientId, "Laissez vide : l'extension s'enregistre automatiquement auprès du service quand il le permet."),
        el("div", { class: "row" }, go)
      );
    }
    paintOAuth();

    return el(
      "div",
      { class: "form", dataset: { form: "mcp" } },
      el("h3", {}, isNew ? "Nouveau serveur MCP" : `Modifier « ${draft.name || draft.url} »`),
      el(
        "div",
        { class: "grid" },
        field("Nom", name, "Sert de préfixe aux outils (ex. « Github__create_issue »)."),
        field("Transport", transport),
        el("div", { class: "field span2" }, el("span", { class: "label" }, "URL du serveur"), url, insecure),
        el("div", { class: "field span2" }, el("span", { class: "label" }, "Token (envoyé en « Authorization: Bearer … »)"), secret.row),
        field("En-têtes HTTP supplémentaires", headers, "Optionnel. Une ligne par en-tête : Nom: valeur. (Si vous définissez Authorization ici, le token ci-dessus est ignoré.)", "span2"),
        el("div", { class: "span2" }, enabled.row)
      ),
      oauthBox,
      msg,
      el(
        "div",
        { class: "row" },
        el(
          "button",
          {
            class: "btn primary",
            type: "button",
            onclick: () => {
              const v = read();
              if (v.error) return msg.set(v.error, "error");
              const perm = requestHost(v.server.url);
              (async () => {
                const granted = await perm;
                const c = await store.loadConfig();
                const i = c.mcpServers.findIndex((x) => x.id === v.server.id);
                if (i === -1) c.mcpServers.push(v.server);
                else c.mcpServers[i] = v.server;
                await store.saveMcpServers(c.mcpServers);
                setNotice(`« ${v.server.name} » enregistré.${granted ? "" : " Attention : l'accès réseau à ce serveur n'a pas été autorisé."}`, granted ? "ok" : "warn");
                rerender();
              })();
            },
          },
          "Enregistrer"
        ),
        el(
          "button",
          {
            class: "btn",
            type: "button",
            onclick: () => {
              const v = read();
              if (v.error) return msg.set(v.error, "error");
              runTest(v.server, requestHost(v.server.url));
            },
          },
          "Tester la connexion"
        ),
        el("button", { class: "btn", type: "button", onclick: close }, "Annuler")
      )
    );
  }

  // ======================= RAG =======================

  async function renderRag(view) {
    const cfg = await store.loadConfig();
    const collections = await ragdb.listCollections();
    view.append(
      el("h2", {}, "RAG — bases de connaissances"),
      el("p", { class: "lead" }, "Importez des documents dans des collections locales (stockées dans le navigateur) ou référencez un service RAG externe : le modèle pourra les interroger comme un outil."),
      embeddingSection(cfg),
      captureSection(cfg, collections),
      collectionsSection(cfg, collections),
      el("h3", {}, "Services RAG distants (HTTP)"),
      el("p", { class: "hint" }, "Référencez un endpoint qui reçoit une requête en JSON et renvoie des extraits. Il devient un outil que le modèle peut appeler."),
      listWithForm({
        items: cfg.remoteRag,
        addLabel: "+ Ajouter un service RAG distant",
        empty: "Aucun service RAG distant.",
        newItem: () => store.newRemoteRag(),
        renderCard: (r, edit) => remoteRagCard(r, edit),
        buildForm: (draft, isNew, close) => remoteRagForm(draft, isNew, close),
      })
    );
  }

  function embeddingSection(cfg) {
    const s = cfg.settings;
    const openaiProviders = cfg.providers.filter((p) => p.type === "openai");
    const provider = el("select", {}, el("option", { value: "" }, "— aucun (recherche lexicale BM25 seule) —"), ...openaiProviders.map((p) => el("option", { value: p.id }, p.name || p.baseUrl)));
    provider.value = s.embedding?.providerId ?? "";
    const embDl = el("datalist", { id: "emb-models" });
    const model = el("input", { type: "text", value: s.embedding?.model ?? "", list: "emb-models", placeholder: "ex. text-embedding-3-small, nomic-embed-text", spellcheck: false, autocomplete: "off" });
    const fillEmbModels = () => {
      const p = openaiProviders.find((x) => x.id === provider.value);
      clear(embDl).append(...(p ? embeddingModels(p) : []).map((m) => el("option", { value: m })));
    };
    fillEmbModels();
    provider.addEventListener("change", fillEmbModels);
    const chunk = el("input", { type: "number", min: 200, max: 8000, step: 50, value: s.ragChunkSize });
    const overlap = el("input", { type: "number", min: 0, max: 2000, step: 10, value: s.ragChunkOverlap });
    const topk = el("input", { type: "number", min: 1, max: 20, value: s.ragTopK });
    const msg = flashBox();
    const num = (n, d, lo, hi) => Math.min(hi, Math.max(lo, parseInt(n.value, 10) || d));
    const saveAll = async () => {
      await store.saveSettings({
        embedding: { providerId: provider.value || null, model: model.value.trim() },
        ragChunkSize: num(chunk, 1000, 200, 8000),
        ragChunkOverlap: num(overlap, 150, 0, 2000),
        ragTopK: num(topk, 5, 1, 20),
      });
      msg.set("Enregistré.", "ok");
    };
    for (const n of [provider, model, chunk, overlap, topk]) n.addEventListener("change", saveAll);
    const test = el(
      "button",
      {
        class: "btn small",
        type: "button",
        onclick: async () => {
          const p = openaiProviders.find((x) => x.id === provider.value);
          if (!p || !model.value.trim()) return msg.set("Choisissez un fournisseur et un modèle d'embeddings.", "error");
          msg.set("Test en cours…", "info");
          const t = withTimeout(20000);
          try {
            const [v] = await embed(p, model.value.trim(), ["test"], { signal: t.signal });
            msg.set(`Embeddings opérationnels (dimension : ${v.length}).`, "ok");
          } catch (e) {
            msg.set(describeError(e, p), "error");
          } finally {
            t.dispose();
          }
        },
      },
      "Tester les embeddings"
    );
    return el(
      "div",
      { class: "card" },
      el("div", { class: "card-head" }, el("span", { class: "title" }, "Recherche et embeddings")),
      el("p", { class: "hint" }, "Sans modèle d'embeddings, la recherche est lexicale (BM25). Avec un modèle, elle devient hybride (lexicale + sémantique). Le modèle est enregistré dans chaque collection à sa création ; pour changer, utilisez « Réindexer »."),
      el("div", { class: "grid" }, field("Fournisseur d'embeddings (compatible OpenAI)", provider), field("Modèle d'embeddings", el("div", {}, model, embDl), "Les modèles d'embeddings du fournisseur sont proposés (champ à remplir après « Tester et charger les modèles » dans l'onglet Fournisseurs)."), field("Taille des extraits (caractères)", chunk), field("Recouvrement (caractères)", overlap), field("Extraits renvoyés (top-k)", topk)),
      el("div", { class: "row" }, test),
      msg
    );
  }

  /** Collection qui reçoit les pages et sélections ajoutées depuis le navigateur (clic droit, bouton « Page »). */
  function captureSection(cfg, collections) {
    const sel = el(
      "select",
      { "aria-label": "Collection de navigation" },
      el("option", { value: "" }, "« Navigation » (créée au premier ajout)"),
      ...collections.map((c) => el("option", { value: c.id }, c.name))
    );
    sel.value = collections.some((c) => c.id === cfg.settings.ragCaptureCollectionId) ? cfg.settings.ragCaptureCollectionId : "";
    const msg = flashBox();
    sel.addEventListener("change", async () => {
      await store.saveSettings({ ragCaptureCollectionId: sel.value });
      msg.set("Enregistré.", "ok");
    });
    return el(
      "div",
      { class: "card", "data-form": "capture" },
      el("div", { class: "card-head" }, el("span", { class: "title" }, "Ajouts depuis le navigateur")),
      el("p", { class: "hint" }, "Clic droit › « Ajouter cette page à la base documentaire » ou « Ajouter la sélection… » : le texte (avec son adresse, pour les citations) est indexé dans cette collection. Ajouter de nouveau la même page remplace la version précédente."),
      field("Collection de destination", sel),
      msg
    );
  }

  function collectionsSection(cfg, collections) {
    const wrap = el("div");
    const newName = el("input", { type: "text", placeholder: "Nom de la nouvelle collection (ex. Documentation produit)" });
    const msg = flashBox();
    const create = async () => {
      const n = newName.value.trim();
      if (!n) return msg.set("Donnez un nom à la collection.", "error");
      const emb = cfg.settings.embedding;
      const c = await ragdb.createCollection(n, emb?.providerId && emb?.model ? emb : null);
      selectedCollection = c.id;
      setNotice(`Collection « ${c.name} » créée.`);
      rerender();
    };
    newName.addEventListener("keydown", (e) => e.key === "Enter" && create());
    wrap.append(
      el("h3", {}, "Collections locales"),
      el("div", { class: "row", style: "margin-top:0" }, el("div", { class: "grow" }, newName), el("button", { class: "btn primary", type: "button", onclick: create }, "Créer")),
      msg
    );
    const cards = el("div", { class: "cards" });
    if (!collections.length) cards.append(el("p", { class: "muted" }, "Aucune collection."));
    for (const c of collections) cards.append(collectionCard(c, cfg));
    wrap.append(cards);
    const sel = collections.find((c) => c.id === selectedCollection);
    if (sel) wrap.append(documentsPanel(sel, cfg));
    return wrap;
  }

  function collectionCard(c, cfg) {
    const emb = cfg.settings.embedding;
    const wanted = emb?.providerId && emb?.model ? emb : null;
    const differs = wanted && (!c.embedding || c.embedding.providerId !== wanted.providerId || c.embedding.model !== wanted.model);
    const msg = flashBox();
    const reindex = el(
      "button",
      {
        class: "btn small",
        type: "button",
        onclick: async () => {
          const embedder = await services.getEmbedder(wanted);
          if (!embedder) return msg.set("Fournisseur d'embeddings introuvable.", "error");
          msg.set("Réindexation…", "info");
          try {
            await ragdb.reindexEmbeddings(c.id, wanted, (texts) => embedder(texts), { onProgress: (d, t) => msg.set(`Réindexation : ${d}/${t}`, "info") });
            setNotice(`« ${c.name} » réindexée avec ${wanted.model}.`);
            rerender();
          } catch (e) {
            msg.set(describeError(e), "error");
          }
        },
      },
      "Réindexer avec les embeddings actuels"
    );
    return el(
      "div",
      { class: "card", dataset: { id: c.id } },
      el(
        "div",
        { class: "card-head" },
        el("span", { class: "title" }, c.name),
        el("span", { class: "badge" }, `${c.docCount} document(s)`),
        el("span", { class: "badge" }, `${c.chunkCount} extraits`),
        c.embedding ? el("span", { class: "badge ok" }, `embeddings : ${c.embedding.model}${c.embedding.dim ? ` (${c.embedding.dim})` : ""}`) : el("span", { class: "badge" }, "BM25 seul")
      ),
      el(
        "div",
        { class: "card-actions" },
        el("button", { class: "btn small", type: "button", onclick: () => ((selectedCollection = selectedCollection === c.id ? null : c.id), rerender()) }, selectedCollection === c.id ? "Masquer les documents" : "Gérer les documents"),
        differs && c.chunkCount ? reindex : null,
        confirmButton("Supprimer", "Confirmer la suppression", async () => {
          await ragdb.deleteCollection(c.id);
          const s = (await store.loadConfig()).settings;
          await store.saveSettings({
            ragCollectionIds: s.ragCollectionIds.filter((x) => x !== c.id),
            ...(s.ragCaptureCollectionId === c.id ? { ragCaptureCollectionId: "" } : {}),
          });
          if (selectedCollection === c.id) selectedCollection = null;
          setNotice(`Collection « ${c.name} » supprimée.`);
          rerender();
        })
      ),
      msg
    );
  }

  const MAX_SQLITE = 500 * 1024 * 1024;
  const stem = (name) => name.replace(/\.[^.]+$/, "");

  /**
   * Transforme un fichier en documents à indexer. Une base `chroma.sqlite3` ou un export JSON de Chroma donne un
   * document par source ; tout autre fichier donne un seul document. Les vecteurs de Chroma ne sont pas repris :
   * les extraits sont ré-encodés avec le modèle d'embeddings de la collection.
   */
  async function fileToDocuments(file, onProgress) {
    if (isExtractable(file.name)) {
      const { text, note } = await readFileText(file, { onProgress });
      return { docs: [{ name: file.name, text }], note, warnings: [] };
    }
    if (/\.(sqlite3?|db)$/i.test(file.name) || file.buffer) {
      if (file.size > MAX_SQLITE) throw new Error("base trop volumineuse (max. 500 Mo).");
      const buf = new Uint8Array(file.buffer ?? (await file.arrayBuffer()));
      if (!isSqliteBuffer(buf)) throw new Error("ce fichier n'est pas une base SQLite (attendu : chroma.sqlite3).");
      const { collections, warnings } = readChromaSqlite(buf);
      const docs = collections.flatMap((c) => chromaToDocuments(c, { fallbackName: stem(file.name) }));
      const n = collections.reduce((a, c) => a + c.records.length, 0);
      return { docs, note: `base Chroma : ${collections.length} collection(s), ${n} enregistrement(s)`, warnings };
    }
    const { text } = await readFileText(file);
    if (/\.(json|jsonl|ndjson)$/i.test(file.name)) {
      const parsed = parseChromaJson(text);
      if (parsed) {
        const docs = parsed.collections.flatMap((c) => chromaToDocuments(c, { fallbackName: stem(file.name) }));
        const n = parsed.collections.reduce((a, c) => a + c.records.length, 0);
        return { docs, note: `export Chroma : ${n} enregistrement(s)`, warnings: [] };
      }
    }
    return { docs: [{ name: file.name, text }], note: "", warnings: [] };
  }

  /** Importe des fichiers (ou pseudo-fichiers { name, size, text() }) dans une collection. */
  async function importDocuments(colId, files, ui) {
    const settings = (await store.loadConfig()).settings;
    const col = await ragdb.getCollection(colId);
    let embedder = null;
    if (col.embedding) {
      const e = await services.getEmbedder(col.embedding);
      if (!e) {
        ui.log("Le fournisseur d'embeddings de cette collection est introuvable : ajoutez-le ou réindexez la collection.", "error");
        return;
      }
      embedder = (texts) => e(texts);
    }
    for (const file of files) {
      const li = ui.log(`${file.name} : lecture…`);
      try {
        const { docs, note, warnings } = await fileToDocuments(file, (i, n) => {
          li.textContent = `${file.name} : lecture de la page ${i}/${n}…`;
          ui.progress(i / n / 2);
        });
        if (!docs.length) throw new Error("aucun texte exploitable.");
        let done = 0;
        const failed = [];
        for (const [i, d] of docs.entries()) {
          li.textContent = `${file.name} : ${note ? note + " — " : ""}indexation ${i + 1}/${docs.length}…`;
          try {
            await ragdb.addDocument(colId, { name: d.name, text: d.text, url: d.url }, {
              chunkSize: settings.ragChunkSize,
              overlap: settings.ragChunkOverlap,
              embedder,
              onProgress: (p, t) => ui.progress((i + p / t) / docs.length),
            });
            done++;
          } catch (e) {
            failed.push(`${d.name} (${e.message || e})`);
          }
        }
        if (!done) throw new Error(failed[0] ?? "aucun document importé.");
        li.className = failed.length ? "warn" : "ok";
        li.textContent =
          `${file.name} : importé` + (note ? ` (${note}` + `, ${done} document(s))` : "") + (failed.length ? ` — ${failed.length} ignoré(s) : ${failed.slice(0, 3).join(" ; ")}` : "") + (warnings.length ? ` — ${warnings.join(" ")}` : "");
      } catch (e) {
        li.className = "error";
        li.textContent = `${file.name} : ${e.message ? describeError(e) : e}`;
      }
    }
    ui.progress(0);
  }

  // Journal d'import conservé par collection : la page est redessinée à la fin d'un import.
  const importLogs = new Map();
  function documentsPanel(col, cfg) {
    if (!importLogs.has(col.id)) importLogs.set(col.id, el("ul", { class: "log" }));
    const logList = importLogs.get(col.id);
    const bar = el("div", {});
    const progress = el("div", { class: "progress", hidden: true }, bar);
    const ui = {
      log(text, cls = "") {
        const li = el("li", { class: cls }, text);
        logList.append(li);
        return li;
      },
      progress(f) {
        progress.hidden = !f;
        bar.style.width = `${Math.round(f * 100)}%`;
      },
    };
    const docsBody = el("tbody");
    // Pages capturées à jour (feature 033) : état de la dernière vérification, par document
    const checks = new Map();
    let lastDocs = [];
    const pageStatus = el("p", { class: "hint", role: "status" });
    const updateChanged = el("button", { class: "btn small", type: "button", hidden: true }, "Mettre à jour les pages modifiées");
    const checkAll = el("button", { class: "btn small", type: "button", hidden: true }, "Vérifier les pages capturées");
    const fmtDate = (t) => new Date(t).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
    // Accès aux sites demandé dans le geste de l'utilisateur (avant tout await)
    const askSites = (docs) => {
      const origins = [...new Set(docs.map((d) => originPattern(d.url)))];
      return origins.length && api?.permissions?.request ? Promise.resolve(api.permissions.request({ origins })).catch(() => false) : Promise.resolve(true);
    };
    const embedderOf = async () => {
      if (!col.embedding) return null;
      const e = await services.getEmbedder(col.embedding);
      if (!e) throw new Error("le fournisseur d'embeddings de cette collection est introuvable.");
      return (t) => e(t);
    };
    const replaceAll = async (items) => {
      const settings = (await store.loadConfig()).settings;
      const embedder = await embedderOf();
      let n = 0;
      for (const { doc, page } of items) {
        await replacePage(col.id, doc, page, { chunkSize: settings.ragChunkSize, overlap: settings.ragChunkOverlap, embedder });
        checks.delete(doc.id);
        n++;
      }
      return n;
    };
    const statusText = (c) =>
      !c ? "" : c.status === "busy" ? "vérification…" : c.status === "same" ? "inchangée" : c.status === "changed" ? `modifiée — ${changeLabel(c.similarity)}` : `inaccessible — ${c.error}. Pour une page réservée aux personnes connectées, recapturez-la par le clic droit depuis la page.`;
    const refreshOne = async (d, granted) => {
      if (!(await granted)) return (pageStatus.textContent = `Accès à ${new URL(d.url).hostname} refusé : mise à jour impossible.`);
      checks.set(d.id, { status: "busy" });
      paintDocs();
      const c = await checkPage(d);
      try {
        if (c.status === "changed") {
          await replaceAll([{ doc: d, page: c.page }]);
          pageStatus.textContent = `« ${d.name} » mise à jour (${changeLabel(c.similarity)}).`;
          return rerender();
        }
        checks.set(d.id, c);
        pageStatus.textContent = c.status === "same" ? `« ${d.name} » : inchangée, rien à mettre à jour.` : `« ${d.name} » : ${statusText(c)}`;
      } catch (e) {
        checks.set(d.id, { status: "error", error: e.message || String(e) });
      }
      paintDocs();
    };
    const paintDocs = async () => {
      let docs;
      try {
        docs = await ragdb.listDocuments(col.id);
      } catch {
        clear(docsBody).append(el("tr", {}, el("td", { colspan: 4, class: "muted" }, "🔒 verrouillé — déverrouillez avec votre mot de passe principal (bandeau en haut de la page) pour voir les documents.")));
        checkAll.hidden = true;
        return [];
      }
      lastDocs = docs;
      clear(docsBody);
      if (!docs.length) docsBody.append(el("tr", {}, el("td", { colspan: 4, class: "muted" }, "Aucun document.")));
      for (const d of docs) {
        const page = isRefreshable(d);
        const c = checks.get(d.id);
        docsBody.append(
          el(
            "tr",
            { dataset: { doc: d.id } },
            el("td", {}, d.name, page ? el("div", { class: "url" }, d.url) : null, c ? el("div", { class: `page-check ${c.status}` }, statusText(c)) : null),
            el("td", {}, `${d.chunkCount} extraits`),
            el("td", {}, page ? `capturée le ${fmtDate(d.addedAt)}` : new Date(d.addedAt).toLocaleDateString("fr-FR")),
            el(
              "td",
              {},
              page ? el("button", { class: "btn small", type: "button", title: `Relire « ${d.name} » à son adresse et remplacer la version enregistrée`, disabled: c?.status === "busy", onclick: () => refreshOne(d, askSites([d])) }, "Mettre à jour") : null,
              el("button", { class: "btn small danger", type: "button", onclick: async () => (await ragdb.deleteDocument(d.id), rerender()) }, "Supprimer")
            )
          )
        );
      }
      checkAll.hidden = !docs.some(isRefreshable);
      updateChanged.hidden = ![...checks.values()].some((c) => c.status === "changed");
      return docs;
    };
    checkAll.addEventListener("click", () => {
      const run = async (docs, granted) => {
        if (!(await granted)) return (pageStatus.textContent = "Accès aux sites refusé : vérification impossible.");
        checkAll.disabled = true;
        for (const d of docs) checks.set(d.id, { status: "busy" });
        await paintDocs();
        for (const d of docs) checks.set(d.id, { ...(await checkPage(d)), doc: d });
        const all = [...checks.values()];
        const count = (s) => all.filter((c) => c.status === s).length;
        pageStatus.textContent = `${docs.length} page(s) vérifiée(s) : ${count("same")} inchangée(s), ${count("changed")} modifiée(s), ${count("error")} inaccessible(s).`;
        checkAll.disabled = false;
        paintDocs();
      };
      // Liste lue en mémoire (dernier affichage) pour demander l'accès sans attendre
      const docs = lastDocs.filter(isRefreshable);
      run(docs, askSites(docs));
    });
    updateChanged.addEventListener("click", async () => {
      const items = [...checks.values()].filter((c) => c.status === "changed").map((c) => ({ doc: c.doc, page: c.page }));
      updateChanged.disabled = true;
      try {
        const n = await replaceAll(items);
        pageStatus.textContent = `${n} page(s) mise(s) à jour.`;
      } catch (e) {
        pageStatus.textContent = `Mise à jour interrompue : ${e.message || e}`;
      }
      updateChanged.disabled = false;
      rerender();
    });
    paintDocs();

    const busy = { v: false };
    const run = async (files) => {
      if (busy.v) return;
      busy.v = true;
      try {
        await importDocuments(col.id, files, ui);
      } finally {
        busy.v = false;
        rerender();
      }
    };
    const picker = el("input", { type: "file", multiple: true, accept: `${READABLE_ACCEPT},.sqlite3,.sqlite,.db`, "aria-label": "Fichiers à importer" });
    picker.addEventListener("change", () => picker.files?.length && run([...picker.files]));
    // Import d'un dossier entier, sous-dossiers compris (feature 026)
    const folder = el("input", { type: "file", multiple: true, webkitdirectory: true, "aria-label": "Dossier à importer" });
    folder.addEventListener("change", () => {
      if (!folder.files?.length) return;
      const { files, skipped, error } = selectFolderFiles([...folder.files]);
      if (error) return ui.log(`Dossier : ${error}`, "error");
      ui.log(`Dossier : ${files.length} fichier(s) à importer, ${skipped} ignoré(s) (fichiers cachés, node_modules, formats non lus).`);
      if (files.length) run(files);
      folder.value = "";
    });
    const pasteName = el("input", { type: "text", placeholder: "Nom du document (ex. notes.md)" });
    const pasteText = el("textarea", { rows: 5, placeholder: "Collez du texte ici…" });
    const addPaste = el(
      "button",
      {
        class: "btn",
        type: "button",
        onclick: () => {
          const content = pasteText.value;
          if (!content.trim()) return ui.log("Rien à ajouter : le texte est vide.", "error");
          run([{ name: pasteName.value.trim() || `texte-${new Date().toISOString().slice(0, 16)}.txt`, content }]);
        },
      },
      "Ajouter le texte"
    );

    return el(
      "div",
      { class: "form", dataset: { form: "documents" } },
      el("h3", {}, `Documents de « ${col.name} »`),
      el("table", { class: "docs" }, el("thead", {}, el("tr", {}, el("th", {}, "Document"), el("th", {}, "Taille"), el("th", {}, "Ajouté"), el("th", {}, el("span", { class: "sr-only" }, "Actions")))), docsBody),
      el("div", { class: "row" }, checkAll, updateChanged),
      pageStatus,
      el(
        "div",
        { class: "import" },
        el("strong", {}, "Importer des fichiers"),
        el("p", { class: "hint" }, "PDF (texte, avec numéros de page), Word (.docx), OpenDocument (.odt, .odp, .ods), PowerPoint (.pptx), Excel (.xlsx : une section par feuille), livres EPUB (sans DRM), texte, Markdown, CSV, JSON, HTML, code source… ainsi que ChromaDB (base chroma.sqlite3 ou export JSON/JSONL : un document par source, ré-indexé avec les embeddings de cette collection). Non pris en charge : PDF scannés (pas de reconnaissance de caractères), anciens formats .doc / .ppt / .xls."),
        picker,
        el("div", { class: "field", style: "margin-top:12px" }, el("span", { class: "label" }, "Ou importer un dossier (avec ses sous-dossiers)"), folder),
        el("div", { class: "field", style: "margin-top:12px" }, el("span", { class: "label" }, "Ou coller du texte"), pasteName, pasteText),
        el("div", { class: "row" }, addPaste),
        progress,
        logList
      )
    );
  }

  function remoteRagCard(r, edit) {
    return el(
      "div",
      { class: `card${r.enabled === false ? " off" : ""}`, dataset: { id: r.id } },
      el("div", { class: "card-head" }, el("span", { class: "title" }, r.name || r.url), r.enabled === false ? el("span", { class: "badge warn" }, "désactivé") : null),
      el("p", { class: "url" }, r.url, tokenInfo(r.token)),
      el(
        "div",
        { class: "card-actions" },
        el("button", { class: "btn small", type: "button", onclick: edit }, "Modifier"),
        confirmButton("Supprimer", "Confirmer la suppression", async () => {
          const c = await store.loadConfig();
          await store.saveRemoteRag(c.remoteRag.filter((x) => x.id !== r.id));
          setNotice(`« ${r.name || r.url} » supprimé.`);
          rerender();
        })
      )
    );
  }

  function remoteRagForm(draft, isNew, close) {
    const name = el("input", { type: "text", value: draft.name, placeholder: "Wiki interne" });
    const desc = el("textarea", { rows: 2 });
    desc.value = draft.description;
    const url = el("input", { type: "url", value: draft.url, placeholder: "https://rag.exemple.org/search", spellcheck: false });
    const secret = secretInput(draft.token);
    const headers = el("textarea", { rows: 2, class: "mono" });
    headers.value = headersToText(draft.headers);
    const body = el("textarea", { rows: 3, class: "mono" });
    body.value = draft.bodyTemplate;
    const path = el("input", { type: "text", value: draft.resultPath, placeholder: "ex. results ou data.items (optionnel)", spellcheck: false });
    const enabled = check("Activé", draft.enabled !== false);
    const msg = flashBox();

    const read = () => {
      const u = checkUrl(url.value);
      if (u.error) return { error: u.error };
      const s = checkSecret(secret.input.value);
      if (s.error) return { error: s.error };
      const h = checkHeaders(headers.value);
      if (h.error) return { error: h.error };
      const tpl = body.value.trim() || '{"query": "{{query}}", "top_k": {{top_k}}}';
      const probe = tpl.replace(/\{\{(query|top_k)\}\}/g, (_, k) => (k === "query" ? "x" : "1"));
      try {
        JSON.parse(probe);
      } catch {
        return { error: "Le modèle de corps n'est pas un JSON valide une fois {{query}} et {{top_k}} remplacés." };
      }
      return { rag: { ...draft, name: name.value.trim() || new URL(u.url).hostname, description: desc.value.trim(), url: u.url, token: s.token, headers: h.headers, bodyTemplate: tpl, resultPath: path.value.trim(), enabled: enabled.input.checked } };
    };

    const runTest = async (rag, perm) => {
      msg.set("Requête de test…", "info");
      await perm;
      const reg = new ToolRegistry({ getConfig: async () => ({ mcpServers: [], remoteRag: [rag], settings: { ...store.DEFAULT_SETTINGS } }) });
      await reg.refresh();
      const r = await reg.call(reg.list()[0].wireName, { query: "test", top_k: 3 });
      msg.set(r.isError ? r.text : `Réponse reçue :\n${r.text.slice(0, 600)}`, r.isError ? "error" : "ok");
    };

    return el(
      "div",
      { class: "form", dataset: { form: "remote-rag" } },
      el("h3", {}, isNew ? "Nouveau service RAG distant" : `Modifier « ${draft.name || draft.url} »`),
      el(
        "div",
        { class: "grid" },
        field("Nom", name, "Devient le nom de l'outil proposé au modèle."),
        field("URL (POST)", url),
        field("Description pour le modèle", desc, "Expliquez ce que contient cette base : le modèle s'en sert pour décider quand l'interroger.", "span2"),
        el("div", { class: "field span2" }, el("span", { class: "label" }, "Token (Bearer)"), secret.row),
        field("En-têtes supplémentaires", headers, "Un par ligne : Nom: valeur.", "span2"),
        field("Modèle du corps JSON", body, "Variables : {{query}} (échappée automatiquement) et {{top_k}}.", "span2"),
        field("Chemin du résultat", path, "Chemin pointé vers la liste d'extraits dans la réponse JSON. Vide = réponse entière."),
        el("div", {}, enabled.row)
      ),
      msg,
      el(
        "div",
        { class: "row" },
        el(
          "button",
          {
            class: "btn primary",
            type: "button",
            onclick: () => {
              const v = read();
              if (v.error) return msg.set(v.error, "error");
              const perm = requestHost(v.rag.url);
              (async () => {
                const granted = await perm;
                const c = await store.loadConfig();
                const i = c.remoteRag.findIndex((x) => x.id === v.rag.id);
                if (i === -1) c.remoteRag.push(v.rag);
                else c.remoteRag[i] = v.rag;
                await store.saveRemoteRag(c.remoteRag);
                setNotice(`« ${v.rag.name} » enregistré.${granted ? "" : " Attention : l'accès réseau n'a pas été autorisé."}`, granted ? "ok" : "warn");
                rerender();
              })();
            },
          },
          "Enregistrer"
        ),
        el(
          "button",
          {
            class: "btn",
            type: "button",
            onclick: () => {
              const v = read();
              if (v.error) return msg.set(v.error, "error");
              runTest(v.rag, requestHost(v.rag.url));
            },
          },
          "Tester"
        ),
        el("button", { class: "btn", type: "button", onclick: close }, "Annuler")
      )
    );
  }

  // ======================= Général =======================

  const SECRET_HEADER = /auth|key|token|secret|cookie/i;

  async function exportConfig(includeSecrets) {
    const cfg = await store.loadConfig({ policy: false }); // réglages de l'utilisateur, sans la stratégie (035)
    const clean = (o) => ({
      ...o,
      token: includeSecrets ? o.token : "",
      headers: includeSecrets ? o.headers : Object.fromEntries(Object.entries(o.headers || {}).filter(([k]) => !SECRET_HEADER.test(k))),
      // Jetons OAuth (feature 028) : jamais dans l'export JSON, même avec les secrets (sauvegarde chiffrée seulement)
      ...(o.oauth ? { oauth: { ...o.oauth, accessToken: "", refreshToken: "", clientSecret: "", expiresAt: null } } : {}),
    });
    const { approvedTools, ...settings } = cfg.settings; // les autorisations ne s'exportent pas
    if (!includeSecrets) settings.webSearchToken = "";
    return {
      format: "ai-chat-sidebar-config",
      version: 1,
      secretsIncluded: !!includeSecrets,
      providers: cfg.providers.map(clean),
      mcpServers: cfg.mcpServers.map(clean),
      remoteRag: cfg.remoteRag.map(clean),
      settings,
    };
  }

  // Un secret local n'est réutilisé que si l'élément importé vise la même origine (schéma + hôte + port) : sinon un
  // fichier piégé reprenant l'identifiant d'un élément existant enverrait le token local au serveur de son choix.
  const originOf = (u) => {
    try {
      return new URL(u).origin;
    } catch {
      return null;
    }
  };
  const sameOrigin = (a, b) => !!originOf(a) && originOf(a) === originOf(b);

  async function importConfig(data) {
    if (!data || data.format !== "ai-chat-sidebar-config" || !Array.isArray(data.providers)) throw new Error("Fichier de configuration non reconnu.");
    const cur = await store.loadConfig();
    const merge = (incoming, existing, make, urlKey) =>
      (incoming ?? []).map((x) => {
        const old = existing.find((e) => e.id === x.id);
        const item = make(x);
        const same = old && sameOrigin(item[urlKey], old[urlKey]);
        if (!item.token) item.token = same && old.token ? old.token : ""; // token local conservé seulement pour la même origine
        if (Object.keys(item.headers || {}).length === 0) item.headers = same ? old.headers : {};
        if ("oauth" in item && same && old.oauth?.accessToken) item.oauth = old.oauth; // connexion OAuth locale conservée (même origine)
        return item;
      });
    await store.saveProviders(merge(data.providers, cur.providers, (x) => store.newProvider(x), "baseUrl"));
    // Jetons OAuth importés ignorés (feature 028) : il faut se reconnecter
    await store.saveMcpServers(merge(data.mcpServers, cur.mcpServers, (x) => store.newMcpServer({ ...x, oauth: x.oauth ? { ...x.oauth, accessToken: "", refreshToken: "", clientSecret: "" } : null }), "url"));
    await store.saveRemoteRag(merge(data.remoteRag, cur.remoteRag, (x) => store.newRemoteRag(x), "url"));
    // Réglages de sécurité jamais importés : autorisations « toujours » et désactivation des confirmations.
    const { approvedTools, confirmTools, ...settings } = data.settings ?? {};
    const s = cur.settings;
    const engine = settings.webEngine ?? s.webEngine;
    const searchUrl = settings.webSearchUrl ?? s.webSearchUrl;
    if (!settings.webSearchToken) {
      const sameSearch = engine === s.webEngine && (engine !== "searxng" || sameOrigin(searchUrl, s.webSearchUrl));
      settings.webSearchToken = sameSearch ? s.webSearchToken : "";
    }
    await store.saveSettings(settings);
  }

  /** Sauvegarde / restauration chiffrées : choix des contenus, phrase de passe, résumé avant restauration. */
  function backupSection() {
    const msg = flashBox();
    const parts = Object.entries(PARTS).map(([k, label]) => ({ k, ...check(label, true) }));
    const pw1 = el("input", { type: "password", autocomplete: "new-password", placeholder: `${MIN_PASSPHRASE} caractères au moins` });
    const pw2 = el("input", { type: "password", autocomplete: "new-password" });
    const make = el("button", { class: "btn primary", type: "button" }, "Créer la sauvegarde");
    make.addEventListener("click", async () => {
      if (pw1.value !== pw2.value) return msg.set("Les deux phrases de passe diffèrent.", "error");
      if (pw1.value.length < MIN_PASSPHRASE) return msg.set(`Phrase de passe trop courte : ${MIN_PASSPHRASE} caractères au moins.`, "error");
      const include = Object.fromEntries(parts.map((p) => [p.k, p.input.checked]));
      if (!Object.values(include).some(Boolean)) return msg.set("Choisissez au moins un contenu.", "error");
      make.disabled = true;
      msg.set("Chiffrement…", "ok");
      try {
        const bytes = await encryptBackup(await collectBackup(include), pw1.value);
        const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
        const a = el("a", { href: url, download: `ai-chat-${new Date().toISOString().slice(0, 10)}.aichat-backup` });
        document.body.append(a);
        a.click();
        a.remove();
        pw1.value = pw2.value = "";
        msg.set("Sauvegarde créée. Conservez la phrase de passe : sans elle, le fichier est illisible.", "ok");
      } catch (e) {
        msg.set(`Sauvegarde impossible : ${e.message}`, "error");
      } finally {
        make.disabled = false;
      }
    });

    const file = el("input", { type: "file", accept: ".aichat-backup", "aria-label": "Fichier de sauvegarde" });
    const pw = el("input", { type: "password", autocomplete: "off" });
    const read = el("button", { class: "btn", type: "button" }, "Lire la sauvegarde");
    const summary = el("div");
    read.addEventListener("click", async () => {
      clear(summary);
      const f = file.files?.[0];
      if (!f) return msg.set("Choisissez un fichier .aichat-backup.", "error");
      read.disabled = true;
      msg.set("Déchiffrement…", "ok");
      try {
        const payload = await decryptBackup(new Uint8Array(await f.arrayBuffer()), pw.value);
        const d = describeBackup(payload);
        msg.set("", "ok");
        const origins = [...(payload.contents.config?.providers ?? []).map((p) => p.baseUrl), ...(payload.contents.config?.mcpServers ?? []).map((m) => m.url), ...(payload.contents.config?.remoteRag ?? []).map((r) => r.url)]
          .filter(Boolean)
          .map((u) => {
            try {
              return originPattern(u);
            } catch {
              return null;
            }
          })
          .filter(Boolean);
        const go = el("button", { class: "btn primary", type: "button" }, "Restaurer");
        go.addEventListener("click", () => {
          // Accès aux serveurs restaurés : demandé dans le clic (geste de l'utilisateur), refusable
          const perm = origins.length && api?.permissions?.request ? Promise.resolve(api.permissions.request({ origins: [...new Set(origins)] })).catch(() => false) : Promise.resolve(true);
          go.disabled = true;
          perm.then(async (ok) => {
            try {
              const done = await restoreBackup(payload);
              setNotice(`Restauré : ${done.join(" ; ")}.${ok === false ? " Accès aux serveurs refusé : ré-autorisez-les depuis chaque fournisseur (« Tester »)." : ""}`, ok === false ? "warn" : "ok");
              rerender();
            } catch (e) {
              go.disabled = false;
              msg.set(`Restauration impossible : ${e.message}`, "error");
            }
          });
        });
        summary.append(
          el(
            "div",
            { class: "card", "data-form": "restore" },
            el("strong", {}, `Sauvegarde du ${d.createdAt ? new Date(d.createdAt).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" }) : "?"}`),
            el(
              "ul",
              {},
              ...[
                d.providers || d.mcpServers || d.remoteRag ? `${d.providers} fournisseur(s), ${d.mcpServers} serveur(s) MCP, ${d.remoteRag} service(s) RAG distant(s), réglages` : null,
                d.prompts ? "prompts personnels et assistants" : null,
                d.conversations ? `${d.conversations} conversation(s)` : null,
                d.collections ? `${d.collections} collection(s), ${d.documents} document(s)` : null,
                d.energyDays ? `bilan énergie (${d.energyDays} jour(s))` : null,
              ]
                .filter(Boolean)
                .map((t) => el("li", {}, t))
            ),
            el("p", { class: "hint" }, "Les éléments de même identifiant seront remplacés, les autres ajoutés. Les clés d'API seront re-chiffrées sur ce poste. Les autorisations « toujours autoriser » ne sont jamais restaurées."),
            el("div", { class: "row" }, go)
          )
        );
      } catch (e) {
        msg.set(e.message, "error");
      } finally {
        read.disabled = false;
      }
    });
    return el(
      "div",
      { "data-form": "backup" },
      el("p", { class: "hint" }, "Un seul fichier, compressé puis chiffré (AES-256-GCM, clé dérivée de votre phrase de passe par PBKDF2, 600 000 itérations) : pour changer de poste ou de profil Firefox. Rien n'est envoyé sur le réseau."),
      el("fieldset", {}, el("legend", {}, "Contenu"), ...parts.map((p) => p.row)),
      el("div", { class: "grid" }, field("Phrase de passe", pw1), field("Confirmation", pw2)),
      el("div", { class: "row" }, make),
      el("h4", {}, "Restaurer"),
      el("div", { class: "grid" }, field("Fichier", file), field("Phrase de passe de la sauvegarde", pw)),
      el("div", { class: "row" }, read),
      summary,
      msg
    );
  }

  /** Journal local des envois (feature 037) : métadonnées seulement, chiffré, export CSV. */
  function sendLogSection(s, rules) {
    const on = check("Tenir un journal des envois (date, fournisseur, modèle, taille, données masquées, outils — jamais le contenu)", !!s.sendLog);
    if (rules.sendLog) {
      on.input.disabled = true;
      on.row.append(el("div", { class: "hint" }, `${LOCK}.`));
    }
    const info = el("p", { class: "hint", role: "status" });
    const tbody = el("tbody");
    const table = el(
      "table",
      { class: "docs sendlog" },
      el("caption", { class: "sr-only" }, "20 derniers envois"),
      el("thead", {}, el("tr", {}, ...["Date", "Fournisseur · modèle", "Local", "Tokens", "Masquées", "Outils", "Sources", "Résultat"].map((h) => el("th", { scope: "col" }, h)))),
      tbody
    );
    const exportBtn = el("button", { class: "btn small", type: "button" }, "Exporter (CSV)");
    const clearBtn = confirmButton("Effacer le journal", "Confirmer l'effacement du journal", async () => {
      await store.clearSendLog();
      paint();
    });
    if (rules.sendLog) clearBtn.hidden = true; // journal imposé : effacement réservé à l'administration (durée de conservation)
    let entries = [];
    const paint = async () => {
      try {
        entries = await store.loadSendLog({ retentionDays: s.retentionDays ?? 0 });
      } catch {
        info.textContent = "🔒 Journal verrouillé : déverrouillez avec votre mot de passe principal.";
        table.hidden = true;
        return;
      }
      table.hidden = !entries.length;
      info.textContent = entries.length ? `${entries.length} envoi(s) enregistré(s), chiffrés dans le profil Firefox, conservés selon la durée ci-dessus (400 jours si illimitée).` : "Aucun envoi enregistré.";
      exportBtn.disabled = !entries.length;
      clear(tbody).append(
        ...entries.slice(0, 20).map((e) =>
          el(
            "tr",
            {},
            el("td", {}, new Date(e.at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })),
            el("td", {}, `${e.provider} · ${e.model}`, el("div", { class: "url" }, e.host)),
            el("td", {}, e.local ? "oui" : "non"),
            el("td", {}, e.tokensIn != null ? `≈ ${e.tokensIn.toLocaleString("fr-FR")}` : "—"),
            el("td", {}, String(e.redacted)),
            el("td", {}, e.tools.join(", ") || "—"),
            el("td", {}, String(e.sources)),
            el("td", {}, outcomeLabel(e.outcome))
          )
        )
      );
    };
    on.input.addEventListener("change", async () => {
      await store.saveSettings({ sendLog: on.input.checked });
      paint();
    });
    exportBtn.addEventListener("click", () => {
      const url = URL.createObjectURL(new Blob([sendLogToCsv(entries)], { type: "text/csv;charset=utf-8" }));
      const a = el("a", { href: url, download: `journal-des-envois-${new Date().toISOString().slice(0, 10)}.csv` });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    });
    paint();
    return el("div", { class: "grid" }, el("div", { class: "span2" }, on.row), el("div", { class: "span2" }, info, el("div", { class: "table-scroll" }, table), el("div", { class: "row" }, exportBtn, clearBtn)));
  }

  async function renderGeneral(view) {
    const cfg = await store.loadConfig();
    const s = cfg.settings;
    const msg = flashBox();
    const saved = async (patch) => {
      await store.saveSettings(patch);
      msg.set("Enregistré.", "ok");
    };
    const sys = el("textarea", { rows: 4 });
    sys.value = s.systemPrompt;
    sys.addEventListener("change", () => saved({ systemPrompt: sys.value }));
    const numberField = (label, key, { min, max, step = 1, hint, nullable = false }) => {
      const input = el("input", { type: "number", min, max, step, value: s[key] ?? "", placeholder: nullable ? "défaut du serveur" : "" });
      input.addEventListener("change", () => {
        const raw = input.value.trim();
        if (!raw) return nullable ? saved({ [key]: null }) : (input.value = s[key]);
        const n = Math.min(max, Math.max(min, Number(raw)));
        input.value = n;
        saved({ [key]: n });
      });
      return field(label, input, hint);
    };
    const autoRetry = check("Relancer automatiquement à la fin de l'attente (3 fois au plus) au lieu de seulement le proposer", s.rateLimitAutoRetry);
    autoRetry.input.addEventListener("change", () => saved({ rateLimitAutoRetry: autoRetry.input.checked }));
    const toolsOn = check("Activer les outils (MCP et RAG)", s.toolsEnabled);
    toolsOn.input.addEventListener("change", () => saved({ toolsEnabled: toolsOn.input.checked }));
    const confirm = check("Demander confirmation avant chaque exécution d'outil (recommandé)", s.confirmTools);
    confirm.input.addEventListener("change", () => saved({ confirmTools: confirm.input.checked }));

    // ---- Recherche web ----
    const web = { webSearchEnabled: s.webSearchEnabled, webEngine: s.webEngine, webSearchUrl: s.webSearchUrl, webSearchToken: s.webSearchToken, webMaxResults: s.webMaxResults, webFetchEnabled: s.webFetchEnabled };
    const webMsg = flashBox();
    const webOn = check("Activer la recherche web (outils web_search et web_fetch pour le modèle)", s.webSearchEnabled);
    const fetchOn = check("Autoriser aussi la lecture du contenu des pages (web_fetch, accès à tous les sites)", s.webFetchEnabled !== false);
    const engine = el("select", {}, ...Object.entries(WEB_ENGINES).map(([id, e]) => el("option", { value: id, text: e.label })));
    engine.value = WEB_ENGINES[s.webEngine] ? s.webEngine : "duckduckgo";
    const webRules = cfg.policy?.rules ?? {}; // stratégie de l'organisation (feature 035)
    if (webRules.disableWebSearch || webRules.localOnly) {
      webOn.input.checked = false;
      webOn.input.disabled = true;
      webOn.row.append(el("div", { class: "hint" }, `${LOCK} : recherche web désactivée.`));
    }
    if (webRules.allowedWebEngines) for (const o of engine.options) o.disabled = !webRules.allowedWebEngines.includes(o.value);
    const webUrl = el("input", { type: "url", value: s.webSearchUrl, placeholder: "https://searx.exemple.org", spellcheck: "false", autocomplete: "off" });
    const webSecret = secretInput(s.webSearchToken, "clé API (Brave) — optionnel pour SearXNG");
    const webToken = webSecret.input;
    const webCount = el("input", { type: "number", min: 1, max: 10, value: s.webMaxResults });
    const urlField = field("URL de l'instance SearXNG", webUrl, "Le format JSON doit être activé côté serveur (search.formats: [html, json]).");
    const tokenField = field("Clé API / token", webSecret.row, "Chiffré dans le profil Firefox, comme les autres clés API.");
    const syncWebFields = () => {
      const e = WEB_ENGINES[engine.value];
      urlField.hidden = !e.needsUrl;
      tokenField.hidden = !(e.needsToken || engine.value === "searxng");
    };
    syncWebFields();
    const saveWeb = async (patch) => {
      Object.assign(web, patch);
      await store.saveSettings(patch);
      webMsg.set("Enregistré.", "ok");
    };
    // Les demandes d'autorisation partent de façon synchrone depuis le clic / changement.
    const askWebAccess = () => {
      const origins = webOrigins(web);
      if (!origins.length || !api?.permissions?.request) return Promise.resolve(true);
      try {
        return Promise.resolve(api.permissions.request({ origins })).catch(() => false);
      } catch {
        return Promise.resolve(false);
      }
    };
    webOn.input.addEventListener("change", () => {
      const on = webOn.input.checked;
      const perm = on ? askWebAccess() : Promise.resolve(true);
      perm.then(async (ok) => {
        if (!ok) {
          webOn.input.checked = false;
          return webMsg.set("Autorisation refusée : la recherche web reste désactivée.", "warn");
        }
        await saveWeb(on ? { webSearchEnabled: true, toolsEnabled: true } : { webSearchEnabled: false });
      });
    });
    fetchOn.input.addEventListener("change", () => {
      Object.assign(web, { webFetchEnabled: fetchOn.input.checked });
      const perm = fetchOn.input.checked && web.webSearchEnabled ? askWebAccess() : Promise.resolve(true);
      perm.then(async (ok) => {
        if (!ok) {
          fetchOn.input.checked = false;
          Object.assign(web, { webFetchEnabled: false });
        }
        await saveWeb({ webFetchEnabled: fetchOn.input.checked });
      });
    });
    engine.addEventListener("change", () => (syncWebFields(), saveWeb({ webEngine: engine.value })));
    webUrl.addEventListener("change", () => {
      const v = webUrl.value.trim();
      if (v && checkUrl(v).error) return webMsg.set("URL invalide.", "error");
      saveWeb({ webSearchUrl: v });
    });
    webToken.addEventListener("change", () => {
      const r = checkSecret(webToken.value);
      if (r.error) return webMsg.set(r.error, "error");
      saveWeb({ webSearchToken: r.token });
    });
    webCount.addEventListener("change", () => {
      const n = Math.min(10, Math.max(1, parseInt(webCount.value, 10) || 5));
      webCount.value = n;
      saveWeb({ webMaxResults: n });
    });
    const webTest = el(
      "button",
      {
        class: "btn",
        type: "button",
        onclick: () => {
          const perm = askWebAccess();
          webTest.disabled = true;
          webMsg.set("Test en cours…", "ok");
          perm
            .then(async (ok) => {
              if (!ok) return webMsg.set("Autorisation refusée.", "warn");
              const results = await webSearch({ ...s, ...web }, "Mozilla Firefox");
              webMsg.set(results.length ? `${results.length} résultat(s). Premier : ${results[0].title} — ${results[0].url}` : "Connexion OK mais aucun résultat.", results.length ? "ok" : "warn");
            })
            .catch((e) => webMsg.set(`Échec : ${e.message || e}`, "error"))
            .finally(() => (webTest.disabled = false));
        },
      },
      "Tester la recherche"
    );

    // ---- Énergie et CO2 ----
    const energyOn = check("Afficher l'estimation de l'énergie et du CO₂ sous chaque réponse", s.showEnergy !== false);
    energyOn.input.addEventListener("change", () => saved({ showEnergy: energyOn.input.checked }));
    const zone = el(
      "select",
      {},
      el("option", { value: "auto", text: "Automatique (selon le fournisseur ; France pour un modèle local)" }),
      ...Object.entries(ZONES).map(([code, z]) => el("option", { value: code, text: `${z.label} (≈ ${z.g} g CO₂e/kWh)` }))
    );
    zone.value = s.co2Zone && (s.co2Zone === "auto" || ZONES[s.co2Zone]) ? s.co2Zone : "auto";
    zone.addEventListener("change", () => saved({ co2Zone: zone.value }));
    const method = el("select", {}, ...Object.entries(ENERGY_METHODS).map(([id, m]) => el("option", { value: id, text: m.label })));
    method.value = ENERGY_METHODS[s.energyMethod] ? s.energyMethod : "ecologits";
    method.addEventListener("change", () => saved({ energyMethod: method.value }));
    const prefer = check("Utiliser les chiffres du fournisseur quand il en donne (Albert / OpenGateLLM)", s.energyPreferProvider !== false);
    prefer.input.addEventListener("change", () => saved({ energyPreferProvider: prefer.input.checked }));

    // ---- Titre de l'application ----
    const titleInput = el("input", { type: "text", value: s.appTitle ?? "AI Chat", maxlength: 40, placeholder: "AI Chat", spellcheck: false });
    titleInput.addEventListener("change", async () => {
      const t = titleInput.value.replace(/\s+/g, " ").trim().slice(0, 40) || "AI Chat";
      titleInput.value = t;
      await saved({ appTitle: t });
      applyTitle(t);
    });

    // ---- Protection des clés API ----
    const vaultMsg = flashBox();
    const pw1 = el("input", { type: "password", placeholder: "Nouveau mot de passe (8 caractères minimum)", autocomplete: "new-password" });
    const pw2 = el("input", { type: "password", placeholder: "Confirmer le mot de passe", autocomplete: "new-password" });
    const setPw = async () => {
      if (pw1.value.length < 8) return vaultMsg.set("Le mot de passe doit contenir au moins 8 caractères.", "error");
      if (pw1.value !== pw2.value) return vaultMsg.set("Les deux mots de passe sont différents.", "error");
      vaultMsg.set("Chiffrement des clés…", "ok");
      try {
        await store.setMasterPassword(pw1.value);
        setNotice("Mot de passe principal enregistré : vos clés API, conversations et documents sont chiffrés avec lui. Il vous sera demandé à chaque nouvelle session du navigateur ; s'il est perdu, les clés devront être ressaisies.");
        rerender();
      } catch (e) {
        vaultMsg.set(e.message || String(e), "error");
      }
    };
    const vaultBox =
      cfg.vaultMode === "password"
        ? el(
            "div",
            {},
            el("p", {}, cfg.vaultLocked ? "🔒 Clés chiffrées par votre mot de passe principal — verrouillées." : "🔐 Clés chiffrées (AES-256-GCM) par votre mot de passe principal — déverrouillées pour cette session."),
            cfg.vaultLocked
              ? null
              : el(
                  "div",
                  { class: "grid" },
                  field("Changer le mot de passe", pw1),
                  field("Confirmation", pw2),
                  el(
                    "div",
                    { class: "row span2" },
                    el("button", { class: "btn", type: "button", onclick: setPw }, "Changer le mot de passe"),
                    el("button", { class: "btn", type: "button", onclick: async () => (await store.lockVault(), setNotice("Clés verrouillées."), rerender()) }, "Verrouiller maintenant"),
                    el(
                      "button",
                      {
                        class: "btn",
                        type: "button",
                        onclick: async () => {
                          await store.removeMasterPassword();
                          setNotice("Mot de passe supprimé : les clés restent chiffrées avec la clé propre à ce navigateur.");
                          rerender();
                        },
                      },
                      "Supprimer le mot de passe"
                    )
                  )
                )
          )
        : el(
            "div",
            {},
            el("p", {}, "🔐 Clés API, conversations, termes à masquer et base documentaire chiffrés (AES-256-GCM) avec une clé propre à ce navigateur, non exportable. Ils n'apparaissent jamais en clair dans le stockage."),
            el("p", { class: "hint" }, "Pour une protection même en cas de copie de votre profil Firefox, ajoutez un mot de passe principal : il sera demandé à chaque nouvelle session du navigateur."),
            el("div", { class: "grid" }, field("Mot de passe principal", pw1), field("Confirmation", pw2)),
            el("div", { class: "row" }, el("button", { class: "btn primary", type: "button", onclick: setPw }, "Protéger par mot de passe"))
          );

    // ---- Durée de conservation (feature 030) ----
    const retention = el(
      "select",
      { "aria-label": "Durée de conservation des conversations" },
      ...[
        [0, "Illimitée"],
        [7, "7 jours"],
        [30, "30 jours"],
        [90, "90 jours"],
        [180, "180 jours"],
        [365, "1 an"],
      ].map(([v, t]) => el("option", { value: String(v), text: t }))
    );
    const rules = cfg.policy?.rules ?? {}; // stratégie de l'organisation (feature 035)
    if (rules.maxRetentionDays) {
      if (![...retention.options].some((o) => Number(o.value) === rules.maxRetentionDays)) retention.append(el("option", { value: String(rules.maxRetentionDays), text: `${rules.maxRetentionDays} jours` }));
      for (const o of retention.options) o.disabled = Number(o.value) === 0 || Number(o.value) > rules.maxRetentionDays;
    }
    retention.value = String(s.retentionDays ?? 0);
    const retentionInfo = el("p", { class: "hint", role: "status" });
    const applyRetention = el("button", { class: "btn small", type: "button", hidden: true }, "Appliquer maintenant");
    const paintRetention = async () => {
      const days = Number(retention.value);
      const n = await store.countExpiredConversations(days);
      retentionInfo.textContent = days ? (n ? `${n} conversation(s) de plus de ${days} jours seront supprimées.` : `Aucune conversation de plus de ${days} jours.`) : "Les conversations sont conservées jusqu'à leur suppression manuelle.";
      applyRetention.hidden = !n;
    };
    retention.addEventListener("change", async () => {
      await store.saveSettings({ retentionDays: Number(retention.value) });
      paintRetention();
    });
    applyRetention.addEventListener("click", async () => {
      const n = await store.purgeOldConversations(Number(retention.value));
      setNotice(`${n} conversation(s) supprimée(s).`);
      paintRetention();
    });
    paintRetention();

    // ---- Longues conversations (feature 017) ----
    const compactOn = check("Résumer automatiquement les anciens échanges à l'approche de la limite (80 %)", s.autoCompact !== false);
    compactOn.input.addEventListener("change", () => saved({ autoCompact: compactOn.input.checked }));

    // ---- Données sensibles (feature 014) ----
    const redactMode = el(
      "select",
      {},
      el("option", { value: "ask", text: "Demander avant l'envoi (recommandé)" }),
      el("option", { value: "auto", text: "Masquer automatiquement" }),
      el("option", { value: "off", text: "Ne pas contrôler" })
    );
    redactMode.value = s.redactMode ?? "ask";
    if (rules.redactMode) for (const o of redactMode.options) o.disabled = o.value === "off" || (rules.redactMode === "auto" && o.value === "ask");
    redactMode.addEventListener("change", () => saved({ redactMode: redactMode.value }));
    const redactLocal = check("Ne pas contrôler les fournisseurs locaux (localhost, réseau privé)", s.redactExemptLocal !== false);
    redactLocal.input.addEventListener("change", () => saved({ redactExemptLocal: redactLocal.input.checked }));
    const redactTools = check("Masquer aussi les résultats d'outils et les extraits documentaires (automatique)", !!s.redactToolResults);
    redactTools.input.addEventListener("change", () => saved({ redactToolResults: redactTools.input.checked }));
    const termsBox = el("textarea", { rows: 4, placeholder: "Société Dupont\nProjet Hermès\n/DOS-\\d{6}/", spellcheck: false });
    termsBox.value = (s.redactTerms ?? []).join("\n");
    const termsMsg = flashBox();
    termsBox.addEventListener("change", async () => {
      const list = termsBox.value.split("\n").map((t) => t.trim()).filter(Boolean);
      const { errors } = compileTerms(list);
      await store.saveSettings({ redactTerms: list });
      termsMsg.set(errors.length ? `Enregistré. Ignorés : ${errors.join(" ")}` : `Enregistré (${list.length} terme(s)).`, errors.length ? "error" : "ok");
    });

    // ---- Affichage (popup / barre latérale) ----
    const mode = el("select", {}, el("option", { value: "sidebar", text: "Barre latérale (défaut)" }), el("option", { value: "popup", text: "Fenêtre popup" }));
    mode.value = s.openMode === "popup" ? "popup" : "sidebar";
    mode.addEventListener("change", () => saved({ openMode: mode.value }));

    // ---- Sauvegarde chiffrée complète (feature 019) ----
    const bk = backupSection();

    const withSecrets = check("Inclure les tokens et en-têtes d'authentification (déconseillé)", false);
    const io = flashBox();
    const exportBtn = el(
      "button",
      {
        class: "btn",
        type: "button",
        onclick: async () => {
          const data = await exportConfig(withSecrets.input.checked);
          const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
          const a = el("a", { href: URL.createObjectURL(blob), download: "ai-chat-config.json" });
          document.body.append(a);
          a.click();
          a.remove();
          io.set(withSecrets.input.checked ? "Exporté, tokens inclus : conservez ce fichier en lieu sûr." : "Exporté sans les tokens.", withSecrets.input.checked ? "warn" : "ok");
        },
      },
      "Exporter la configuration"
    );
    const importInput = el("input", { type: "file", accept: ".json,application/json", "aria-label": "Fichier de configuration à importer (JSON)" });
    importInput.addEventListener("change", async () => {
      try {
        const file = importInput.files[0];
        if (!file) return;
        await importConfig(JSON.parse(await file.text()));
        setNotice("Configuration importée. Les tokens absents du fichier ont été conservés.");
        rerender();
      } catch (e) {
        io.set(`Import impossible : ${e.message}`, "error");
      }
    });

    view.append(
      el("h2", {}, "Général"),
      msg,
      el("h3", {}, "Comportement du modèle"),
      el("div", { class: "grid" }, field("Prompt système", sys, "Instructions envoyées au début de chaque conversation.", "span2"), numberField("Température", "temperature", { min: 0, max: 2, step: 0.1, nullable: true, hint: "Vide = valeur par défaut du serveur. Certains modèles de raisonnement refusent ce paramètre." }), numberField("Longueur max. de réponse (API Anthropic)", "maxTokens", { min: 256, max: 128000, step: 256, hint: "Paramètre obligatoire pour Anthropic ; ignoré pour les API compatibles OpenAI." })),
      el("h3", {}, "Données transmises et confidentialité"),
      el(
        "p",
        { class: "hint" },
        "Ce que signifient les catégories de données affichées par Firefox à l'installation, où vont vos données et ce qui reste dans le navigateur : ",
        el("a", { href: "../welcome/welcome.html", target: "_blank", rel: "noopener" }, "Données transmises et confidentialité"),
        "."
      ),
      el("h3", {}, "Conservation des conversations"),
      el(
        "div",
        { class: "grid" },
        field("Supprimer automatiquement les conversations non modifiées depuis", retention, `Suppression définitive, à l'ouverture du chat ou des paramètres. La conversation ouverte n'est jamais supprimée pendant son utilisation. Le bilan énergie n'est pas concerné.${rules.maxRetentionDays ? ` ${LOCK} : ${rules.maxRetentionDays} jours au plus.` : ""}`),
        el("div", {}, retentionInfo, applyRetention)
      ),
      el("h3", {}, "Journal des envois"),
      sendLogSection(s, rules),
      el("h3", {}, "Longues conversations"),
      el(
        "div",
        { class: "grid" },
        el("div", { class: "span2" }, compactOn.row),
        numberField("Limite de contexte imposée (tokens)", "contextWindow", { min: 0, max: 2000000, step: 1000, hint: "0 = limite connue du modèle (Claude 200 k, GPT-4o 128 k, Mistral 128 k…), sinon 32 000. Le résumé est demandé au même fournisseur que la conversation." })
      ),
      el("h3", {}, "Données sensibles"),
      el(
        "div",
        { class: "grid" },
        field("Avant l'envoi d'une question", redactMode, (rules.redactMode ? `${LOCK} : contrôle obligatoire. ` : "") + "Détection locale des adresses e-mail, téléphones, IBAN, numéros de sécurité sociale, cartes bancaires, clés d'API et adresses IP. Masquées, elles sont remplacées par des marqueurs ([E-MAIL 1]…) dans ce qui part vers le fournisseur ; vous voyez toujours les vraies valeurs. Les résultats d'outils et extraits documentaires sont contrôlés si l'option ci-dessous est cochée."),
        el("div", { class: "span2" }, redactLocal.row),
        field("Termes personnels à masquer", termsBox, "Un par ligne : noms de clients, de projets, numéros de dossiers… Casse et accents ignorés, mots entiers. Motif avancé : /expression/ (ex. /DOS-\\d{6}/).", "span2"),
        el("div", { class: "span2" }, termsMsg),
        el("div", { class: "span2" }, redactTools.row)
      ),
      el("h3", {}, "Limite de requêtes (HTTP 429)"),
      el("div", { class: "grid" }, numberField("Attente avant de proposer la relance (secondes)", "rateLimitWaitSec", { min: 1, max: 3600, hint: "Défaut : 180 s (3 minutes). Si le serveur envoie un en-tête Retry-After plus long, il est respecté." }), el("div", { class: "span2" }, autoRetry.row)),
      el("h3", {}, "Énergie et CO₂"),
      el(
        "div",
        { class: "grid" },
        el("div", { class: "span2" }, energyOn.row),
        field("Méthode de calcul", method, "EcoLogits : modèle détaillé (GPU, serveur, refroidissement). SAEF : forfait par 1 000 tokens selon 3 classes de taille, cartes graphiques seules (chiffres environ 4 fois plus bas)."),
        el("div", { class: "span2" }, prefer.row),
        field("Électricité du centre de données", zone, "Sert à convertir l'énergie en CO₂ quand le fournisseur ne donne pas ce chiffre. Ordre de grandeur à un facteur 2 ou 3 près.")
      ),
      el("h3", {}, "Protection des clés API"),
      vaultMsg,
      vaultBox,
      el("h3", {}, "Affichage"),
      el("div", { class: "grid" }, field("Titre de l'application", titleInput, "Affiché dans la barre latérale, le popup, l'onglet, l'info-bulle du bouton et cette page (40 caractères maximum)."), field("Le bouton de la barre d'outils ouvre", mode, "En popup, la fenêtre se ferme dès que vous cliquez ailleurs et interrompt une réponse en cours. Le raccourci Alt+Maj+Y ouvre toujours la barre latérale.")),
      el("h3", {}, "Recherche web"),
      webMsg,
      el("div", { class: "grid" }, el("div", { class: "span2" }, webOn.row), field("Moteur de recherche", engine), field("Nombre de résultats", webCount), el("div", { class: "span2" }, urlField), el("div", { class: "span2" }, tokenField), el("div", { class: "span2" }, fetchOn.row)),
      el("div", { class: "row" }, webTest),
      el("p", { class: "hint" }, "Le modèle ne reçoit que les extraits renvoyés par le moteur ; les requêtes et pages demandées sont visibles dans la carte d'outil et soumises à confirmation. Les adresses locales et privées sont refusées par web_fetch."),
      el("h3", {}, "Outils"),
      el("div", { class: "grid" }, el("div", { class: "span2" }, toolsOn.row), el("div", { class: "span2" }, confirm.row), numberField("Tours d'outils maximum par message", "maxToolRounds", { min: 0, max: 30, hint: "Évite les boucles d'appels sans fin." }), numberField("Taille max. d'un résultat d'outil (caractères)", "maxToolResultChars", { min: 1000, max: 200000, step: 1000 })),
      el(
        "p",
        { class: "hint" },
        `Outils autorisés en permanence : ${s.approvedTools.length}. `,
        s.approvedTools.length ? el("button", { class: "btn small", type: "button", onclick: async () => (await store.saveSettings({ approvedTools: [] }), setNotice("Autorisations réinitialisées."), rerender()) }, "Tout réinitialiser") : null
      ),
      el("h3", {}, "Sauvegarde chiffrée complète"),
      bk,
      el("h3", {}, "Export de la configuration (JSON, non chiffré)"),
      el("div", { class: "row", style: "margin-top:0" }, exportBtn, withSecrets.row),
      el("div", { class: "row" }, el("span", {}, "Importer :"), importInput),
      io,
      el("h3", {}, "Données"),
      el("div", { class: "row", style: "margin-top:0" }, confirmButton("Supprimer toutes les conversations", "Confirmer : tout supprimer", async () => (await store.deleteAllConversations(), await store.setLastConversationId(null), setNotice("Conversations supprimées."), rerender()))),
      el("div", { class: "callout" }, "Confidentialité : l'extension n'a aucun serveur propre. Vos messages, extraits RAG et résultats d'outils ne sont envoyés qu'aux URLs que vous configurez. Les tokens sont chiffrés (AES-256-GCM) dans le profil Firefox ; ajoutez un mot de passe principal pour les protéger même en cas de copie du profil. N'utilisez que des clés révocables et, si possible, à portée limitée.")
    );
  }

  // ---- Prompts personnels et assistants (feature 016) ---------------------------------------------------

  async function renderAssistantsTab(view) {
    const cfg = await store.loadConfig();
    const s = cfg.settings;
    const prompts = s.userPrompts ?? [];
    const assistants = s.assistants ?? [];
    view.append(
      el("h2", {}, "Prompts et assistants"),
      el("h3", {}, "Prompts personnels (commandes /)"),
      el("p", { class: "lead" }, "Tapez / dans le chat pour les insérer. Variables : {saisie} (texte tapé après la commande), {date}, {heure}, {page} et {sélection} (la page ou la sélection est jointe comme avec le bouton « Page »). Le texte est inséré dans la saisie : relisez-le avant d'envoyer."),
      listWithForm({
        items: prompts,
        addLabel: "+ Nouveau prompt",
        empty: "Aucun prompt.",
        newItem: () => newPrompt(),
        renderCard: (p, edit) =>
          el(
            "div",
            { class: "card", dataset: { id: p.id } },
            el("div", { class: "card-head" }, el("span", { class: "title" }, `/${p.name}`), el("span", { class: "muted" }, p.title)),
            el("p", { class: "hint prompt-text" }, p.text.length > 160 ? `${p.text.slice(0, 160)}…` : p.text),
            el(
              "div",
              { class: "card-actions" },
              el("button", { class: "btn small", type: "button", onclick: edit }, "Modifier"),
              confirmButton("Supprimer", "Confirmer la suppression", async () => {
                await store.saveSettings({ userPrompts: prompts.filter((x) => x.id !== p.id) });
                setNotice(`Prompt /${p.name} supprimé.`);
                rerender();
              })
            )
          ),
        buildForm: (draft, isNew, close) => promptForm(draft, isNew, close, prompts),
      }),
      el("h3", {}, "Assistants"),
      el("p", { class: "lead" }, "Un assistant regroupe un prompt système, un fournisseur et un modèle, des collections documentaires, la recherche web et les serveurs MCP utiles à un usage. Choisissez-le en un clic en haut du chat. La confirmation des outils reste celle des réglages généraux."),
      listWithForm({
        items: assistants,
        addLabel: "+ Nouvel assistant",
        empty: "Aucun assistant : le chat utilise les réglages généraux.",
        newItem: () => newAssistant(),
        renderCard: (a, edit) =>
          el(
            "div",
            { class: "card", dataset: { id: a.id } },
            el("div", { class: "card-head" }, el("span", { class: "title" }, `${a.emoji || "🤖"} ${a.name || "Sans nom"}`), s.activeAssistantId === a.id ? el("span", { class: "badge ok" }, "actif") : null),
            el("p", { class: "hint" }, assistantSummary(a, cfg)),
            el(
              "div",
              { class: "card-actions" },
              el("button", { class: "btn small", type: "button", onclick: edit }, "Modifier"),
              confirmButton("Supprimer", "Confirmer la suppression", async () => {
                await store.saveSettings({ assistants: assistants.filter((x) => x.id !== a.id), ...(s.activeAssistantId === a.id ? { activeAssistantId: null } : {}) });
                setNotice(`Assistant « ${a.name} » supprimé.`);
                rerender();
              })
            )
          ),
        buildForm: (draft, isNew, close) => assistantForm(draft, isNew, close, cfg),
      })
    );
  }

  function promptForm(p, isNew, close, prompts) {
    const msg = flashBox();
    const name = el("input", { type: "text", value: p.name, placeholder: "ex. resume", spellcheck: false, autocomplete: "off" });
    const title = el("input", { type: "text", value: p.title, placeholder: "ex. Résumer la page" });
    const text = el("textarea", { rows: 6 });
    text.value = p.text;
    // Prompts à variables (feature 038) : champs détectés affichés pendant la saisie
    const detected = el("p", { class: "hint", role: "status" });
    const paintVars = () => {
      const vars = promptVariables(text.value);
      detected.textContent = vars.length ? `Formulaire à l'insertion : ${vars.map((v) => (v.kind === "select" ? `${v.name} (choix : ${v.options.join(", ")})` : v.kind === "textarea" ? `${v.name} (plusieurs lignes)` : v.default ? `${v.name} (défaut : ${v.default})` : v.name)).join(" · ")}.` : "";
    };
    text.addEventListener("input", paintVars);
    paintVars();
    const save = async () => {
      const n = name.value.trim().replace(/^\//, "");
      if (!/^[\p{L}\p{N}_-]{1,32}$/u.test(n)) return msg.set("Nom de commande : lettres, chiffres, - ou _, 32 caractères au plus, sans espace.", "error");
      if (prompts.some((x) => x.name === n && x.id !== p.id)) return msg.set(`La commande /${n} existe déjà.`, "error");
      if (!text.value.trim()) return msg.set("Le texte du prompt est vide.", "error");
      const item = { ...p, name: n, title: title.value.trim(), text: text.value };
      await store.saveSettings({ userPrompts: isNew ? [...prompts, item] : prompts.map((x) => (x.id === p.id ? item : x)) });
      setNotice(`Prompt /${n} enregistré.`);
      rerender();
    };
    return el(
      "div",
      { class: "card form", "data-form": "prompt" },
      el("div", { class: "grid" }, field("Commande", name, "Tapée après « / » dans le chat."), field("Titre", title), field("Texte du prompt", text, "Variables prédéfinies : {saisie} {date} {heure} {page} {sélection}. Vos propres champs, demandés dans un formulaire avant l'insertion : {destinataire}, valeur par défaut {ton=courtois}, liste {ton:formel|amical}, plusieurs lignes {contexte+}.", "span2"), el("div", { class: "span2" }, detected)),
      msg,
      el("div", { class: "row" }, el("button", { class: "btn primary", type: "button", onclick: save }, "Enregistrer"), el("button", { class: "btn", type: "button", onclick: close }, "Annuler"))
    );
  }

  function assistantSummary(a, cfg) {
    const prov = a.providerId ? cfg.providers.find((p) => p.id === a.providerId) : null;
    return [
      prov ? `${prov.name}${a.model ? ` · ${a.model}` : ""}` : a.providerId ? "fournisseur supprimé" : "fournisseur courant",
      Array.isArray(a.ragCollectionIds) ? `${a.ragCollectionIds.length} collection(s)` : "collections par défaut",
      { inherit: "web par défaut", on: "web activé", off: "web désactivé" }[a.webSearch] ?? "",
      Array.isArray(a.mcpServerIds) ? `${a.mcpServerIds.length} serveur(s) MCP` : "tous les serveurs MCP",
      a.localOnly ? "🔒 local uniquement" : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }

  async function assistantForm(a, isNew, close, cfg) {
    const msg = flashBox();
    const name = el("input", { type: "text", value: a.name, placeholder: "ex. Juriste" });
    const emoji = el("input", { type: "text", value: a.emoji, maxlength: 4, style: "width:4em" });
    const sys = el("textarea", { rows: 5, placeholder: "Vide = prompt système des réglages généraux" });
    sys.value = a.systemPrompt;
    const prov = el("select", {}, el("option", { value: "", text: "— fournisseur courant —" }), ...cfg.providers.map((p) => el("option", { value: p.id, text: p.name || p.baseUrl })));
    prov.value = a.providerId ?? "";
    const model = el("input", { type: "text", value: a.model, placeholder: "vide = modèle habituel du fournisseur", list: "assistant-models" });
    const models = el("datalist", { id: "assistant-models" });
    const fillModels = () => {
      const p = cfg.providers.find((x) => x.id === prov.value);
      clear(models).append(...(p?.models ?? []).map((m) => el("option", { value: typeof m === "string" ? m : m.id })));
    };
    prov.addEventListener("change", fillModels);
    fillModels();
    const collections = await ragdb.listCollections();
    const colInherit = check("Collections des réglages généraux", !Array.isArray(a.ragCollectionIds));
    const colBoxes = collections.map((c) => ({ c, ...check(`${c.name} (${c.docCount} doc.)`, Array.isArray(a.ragCollectionIds) && a.ragCollectionIds.includes(c.id)) }));
    const web = el("select", {}, el("option", { value: "inherit", text: "Comme les réglages généraux" }), el("option", { value: "on", text: "Activée" }), el("option", { value: "off", text: "Désactivée" }));
    web.value = a.webSearch ?? "inherit";
    const strict = el("select", { "aria-label": "Répondre uniquement à partir des documents" }, el("option", { value: "inherit", text: "Comme le panneau Outils" }), el("option", { value: "on", text: "Oui : refus sans source, phrases non citées signalées" }), el("option", { value: "off", text: "Non" }));
    strict.value = a.ragStrict === true ? "on" : a.ragStrict === false ? "off" : "inherit";
    const localOnly = check("Confidentiel — local uniquement : fournisseur, outils et embeddings sur cet ordinateur ou le réseau privé ; recherche web coupée", !!a.localOnly);
    const hasLocal = cfg.providers.some((p) => isLocalUrl(p.baseUrl));
    const localHint = el("p", { class: "hint" }, hasLocal ? "Choisissez de préférence un fournisseur local ci-dessus." : "⚠️ Aucun fournisseur local configuré (ex. Ollama : http://localhost:11434/v1) : l'envoi sera bloqué tant que vous n'en ajoutez pas un.");
    const mcpAll = check("Tous les serveurs MCP activés", !Array.isArray(a.mcpServerIds));
    const mcpBoxes = cfg.mcpServers.map((m) => ({ m, ...check(m.name || m.url, Array.isArray(a.mcpServerIds) && a.mcpServerIds.includes(m.id)) }));
    const sync = () => {
      for (const b of colBoxes) b.input.disabled = colInherit.input.checked;
      for (const b of mcpBoxes) b.input.disabled = mcpAll.input.checked;
    };
    colInherit.input.addEventListener("change", sync);
    mcpAll.input.addEventListener("change", sync);
    sync();
    const save = async () => {
      if (!name.value.trim()) return msg.set("Donnez un nom à l'assistant.", "error");
      const item = {
        ...a,
        name: name.value.trim().slice(0, 40),
        emoji: emoji.value.trim() || "🤖",
        systemPrompt: sys.value,
        providerId: prov.value || null,
        model: model.value.trim(),
        ragCollectionIds: colInherit.input.checked ? null : colBoxes.filter((b) => b.input.checked).map((b) => b.c.id),
        webSearch: web.value,
        mcpServerIds: mcpAll.input.checked ? null : mcpBoxes.filter((b) => b.input.checked).map((b) => b.m.id),
        localOnly: localOnly.input.checked,
        ragStrict: strict.value === "inherit" ? null : strict.value === "on", // feature 036
      };
      if (item.ragStrict && Array.isArray(item.ragCollectionIds) && !item.ragCollectionIds.length) return msg.set("« Documents uniquement » : cochez au moins une collection (ou les collections des réglages généraux).", "error");
      if (item.localOnly && item.providerId && !isLocalUrl(cfg.providers.find((p) => p.id === item.providerId)?.baseUrl)) return msg.set("Assistant confidentiel : choisissez un fournisseur local, ou « fournisseur courant ».", "error");
      const list = (await store.loadConfig()).settings.assistants ?? [];
      await store.saveSettings({ assistants: isNew ? [...list, item] : list.map((x) => (x.id === a.id ? item : x)) });
      setNotice(`Assistant « ${item.name} » enregistré.`);
      rerender();
    };
    return el(
      "div",
      { class: "card form", "data-form": "assistant" },
      el(
        "div",
        { class: "grid" },
        field("Nom", name),
        field("Emoji", emoji),
        field("Prompt système", sys, "Remplace celui des réglages généraux pour cet assistant.", "span2"),
        field("Fournisseur", prov),
        field("Modèle", model),
        field("Recherche web", web),
        el("div", { class: "span2" }, localOnly.row, localHint),
        el("fieldset", { class: "span2" }, el("legend", {}, "Collections documentaires"), colInherit.row, ...(collections.length ? colBoxes.map((b) => b.row) : [el("p", { class: "hint" }, "Aucune collection (onglet RAG).")])),
        field("Répondre uniquement à partir des documents", strict, "Sans extrait pertinent dans les collections, la question n'est pas envoyée ; les phrases sans source [n] sont signalées.", "span2"),
        el("fieldset", { class: "span2" }, el("legend", {}, "Serveurs MCP"), mcpAll.row, ...(cfg.mcpServers.length ? mcpBoxes.map((b) => b.row) : [el("p", { class: "hint" }, "Aucun serveur MCP.")]))
      ),
      models,
      msg,
      el("div", { class: "row" }, el("button", { class: "btn primary", type: "button", onclick: save }, "Enregistrer"), el("button", { class: "btn", type: "button", onclick: close }, "Annuler"))
    );
  }

  // ---- Bilan énergie cumulé (feature 020) ---------------------------------------------------------------

  async function renderEnergy(view) {
    const log = await store.loadEnergyLog();
    const s = summarizeLog(log);
    const stat = (label, v) =>
      el(
        "div",
        { class: "card stat" },
        el("div", { class: "stat-label" }, label),
        el("div", { class: "stat-value" }, formatWh(v.wh)),
        el("div", { class: "hint" }, `${formatG(v.g)} · ${v.n} réponse(s) · ${v.tokens.toLocaleString("fr-FR")} tokens${v.eur ? ` · ≈ ${formatEur(v.eur)}` : ""}`)
      );
    const max = Math.max(...s.days30.map((d) => d.wh), 1e-9);
    const chart = el(
      "div",
      { class: "bars", role: "img", "aria-label": `Énergie par jour sur 30 jours, maximum ${formatWh(max)}` },
      ...s.days30.map((d) =>
        el("div", { class: "bar", title: `${new Date(`${d.day}T12:00:00`).toLocaleDateString("fr-FR", { dateStyle: "medium" })} : ${formatWh(d.wh)}`, style: `height:${Math.max(d.wh ? 2 : 0, Math.round((d.wh / max) * 100))}%` })
      )
    );
    const rows = s.byModel.map((m) => el("tr", {}, el("td", {}, m.key), el("td", { class: "num" }, String(m.n)), el("td", { class: "num" }, formatWh(m.wh)), el("td", { class: "num" }, formatG(m.g)), el("td", { class: "num" }, m.eur ? formatEur(m.eur) : "—")));
    // Budget mensuel et suggestion de modèle plus léger (feature 029)
    const cfg = await store.loadConfig();
    const budget = el("input", { type: "number", min: 0, step: 1, value: String(cfg.settings.energyBudgetWh ?? 0), "aria-label": "Budget mensuel en wattheures" });
    const budgetMsg = flashBox();
    budget.addEventListener("change", async () => {
      const v = Math.max(0, Math.round(Number(budget.value) || 0));
      await store.saveSettings({ energyBudgetWh: v });
      budgetMsg.set(v ? `Budget enregistré : ${formatWh(v)} par mois.` : "Aucun budget.", "ok");
      rerender();
    });
    const b = cfg.settings.energyBudgetWh;
    const ratio = b > 0 ? s.month.wh / b : 0;
    const gauge = b > 0 ? el("div", { class: `gauge${ratio >= 1 ? " over" : ratio >= 0.8 ? " near" : ""}`, role: "meter", "aria-valuemin": "0", "aria-valuemax": String(b), "aria-valuenow": String(Math.round(s.month.wh * 1000) / 1000), "aria-label": "Consommation du mois par rapport au budget" }, el("div", { class: "gauge-fill", style: `width:${Math.min(100, Math.round(ratio * 100))}%` })) : null;
    // Budget mensuel en euros (feature 040)
    const costBudget = el("input", { type: "text", inputmode: "decimal", value: cfg.settings.costBudgetEur ? String(cfg.settings.costBudgetEur).replace(".", ",") : "0", "aria-label": "Budget mensuel en euros" });
    const costMsg = flashBox();
    costBudget.addEventListener("change", async () => {
      const v = Math.max(0, Math.round((Number(costBudget.value.replace(",", ".").replace(/\s/g, "")) || 0) * 100) / 100);
      await store.saveSettings({ costBudgetEur: v });
      costMsg.set(v ? `Budget enregistré : ${formatEur(v)} par mois.` : "Aucun budget en euros.", "ok");
      rerender();
    });
    const cb = cfg.settings.costBudgetEur;
    const cratio = cb > 0 ? (s.month.eur ?? 0) / cb : 0;
    const costGauge = cb > 0 ? el("div", { class: `gauge${cratio >= 1 ? " over" : cratio >= 0.8 ? " near" : ""}`, role: "meter", "aria-valuemin": "0", "aria-valuemax": String(cb), "aria-valuenow": String(s.month.eur ?? 0), "aria-label": "Coût du mois par rapport au budget en euros" }, el("div", { class: "gauge-fill", style: `width:${Math.min(100, Math.round(cratio * 100))}%` })) : null;
    const priced = cfg.providers.some((p) => cleanPrices(p.prices).length);
    const suggest = check("Suggérer un modèle plus léger après une question simple (vous gardez le choix)", cfg.settings.energySuggest !== false);
    suggest.input.addEventListener("change", () => store.saveSettings({ energySuggest: suggest.input.checked }));

    view.append(
      el("h2", {}, "Bilan énergie, CO₂ et coût"),
      el("p", { class: "lead" }, "Cumul des estimations affichées sous les réponses, calculé et conservé sur cet appareil uniquement (400 jours au plus). Supprimer une conversation ne modifie pas ce bilan."),
      el("div", { class: "stats" }, stat("Aujourd'hui", s.today), stat("7 derniers jours", s.week), stat("Ce mois-ci", s.month), stat("Total", s.total)),
      s.total.n
        ? el("p", {}, `Au total, c'est comparable à : ${analogies(s.total.wh, s.total.g).slice(0, 3).join(" ; ")}.`)
        : el("p", { class: "muted" }, "Aucune estimation enregistrée pour l'instant."),
      el("h3", {}, "Budget mensuel"),
      field("Budget (Wh par mois, 0 = aucun)", budget, "Une notice s'affiche à 80 % puis à 100 % du budget, une seule fois par mois. Rien n'est jamais bloqué."),
      gauge,
      b > 0 ? el("p", { class: "hint" }, `Ce mois-ci : ${formatWh(s.month.wh)} sur ${formatWh(b)} (${Math.round(ratio * 100)} %).`) : null,
      budgetMsg,
      suggest.row,
      el("h3", {}, "Coût en euros"),
      priced ? null : el("p", { class: "hint" }, "Aucun tarif saisi : ajoutez les tarifs de vos modèles dans l'onglet Fournisseurs IA (€ par million de tokens) pour suivre le coût."),
      field("Budget (€ par mois, 0 = aucun)", costBudget, "Une notice s'affiche à 80 % puis à 100 % du budget, une seule fois par mois. Rien n'est jamais bloqué. Calcul local d'après vos tarifs."),
      costGauge,
      cb > 0 ? el("p", { class: "hint" }, `Ce mois-ci : ${formatEur(s.month.eur ?? 0)} sur ${formatEur(cb)} (${Math.round(cratio * 100)} %).`) : null,
      costMsg,
      el("h3", {}, "30 derniers jours"),
      chart,
      el("h3", {}, "Par fournisseur et modèle"),
      rows.length
        ? el("table", { class: "docs" }, el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Fournisseur · modèle"), el("th", { scope: "col" }, "Réponses"), el("th", { scope: "col" }, "Énergie"), el("th", { scope: "col" }, "CO₂e"), el("th", { scope: "col" }, "Coût"))), el("tbody", {}, ...rows))
        : el("p", { class: "muted" }, "—"),
      el("p", { class: "hint" }, "Ordres de grandeur (valeurs centrales des fourchettes, à un facteur 2 ou 3 près) : centre de données seulement, hors appareil, réseau, entraînement et fabrication du matériel."),
      el(
        "div",
        { class: "row" },
        el("button", { class: "btn", type: "button", onclick: () => download(document, `bilan-energie-${new Date().toISOString().slice(0, 10)}.csv`, logToCsv(log), "text/csv") }, "Exporter en CSV"),
        confirmButton("Remettre à zéro", "Confirmer la remise à zéro", async () => {
          await store.saveEnergyLog({ version: 1, days: {} });
          setNotice("Bilan remis à zéro.");
          rerender();
        })
      )
    );
  }

  const RENDER = { providers: renderProviders, energy: renderEnergy, mcp: renderMcp, rag: renderRag, assistants: renderAssistantsTab, general: renderGeneral };

  // Clés enregistrées en clair par une version antérieure : chiffrées dès l'ouverture.
  await store.migrateSecrets().catch(() => {});
  store.onConfigChanged((changes) => {
    if ("vaultKey" in changes || "vault" in changes) rerender(); // déverrouillé / verrouillé depuis une autre page
  });

  const initial = (location.hash || "").slice(1);
  await show(RENDER[initial] ? initial : "providers");
  return { show, importDocuments, exportConfig, importConfig, services };
}

if (!globalThis.__AICHAT_NO_AUTOINIT__) init();
