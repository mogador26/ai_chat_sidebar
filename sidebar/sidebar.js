// Barre latérale : chat en streaming, outils (MCP / RAG) avec confirmation, historique.
import { el, clear, icon, hydrateIcons, sleep } from "../lib/dom.js";
import { renderMarkdown } from "../lib/markdown.js";
import * as store from "../lib/storage.js";
import { listModelsDetailed, describeError, LLMError, kindOf, chatModels, chat } from "../lib/llm.js";
import * as ragdb from "../lib/ragdb.js";
import { createServices } from "../lib/services.js";
import { runAgent } from "../lib/agent.js";
import { splitThink, originPattern } from "../lib/util.js";
import { webOrigins } from "../lib/web.js";
import { buildMailto, parseAddresses, suggestSubject, composeBody, MAILTO_SAFE_LENGTH } from "../lib/mail.js";
import { lighterModel } from "../lib/energylog.js";
import { estimateTokens, conversationTokens, contextWindow, planCompaction, buildView, summaryRequest, formatTokens } from "../lib/context.js";
import { parseCommand, matchPrompts, expandPrompt, activeAssistant, effectiveSettings, promptVariables, fillPrompt } from "../lib/assistants.js";
import { SHEET_TYPES, rowsFromTable } from "../lib/sheetwriter.js";
import { formatEur } from "../lib/cost.js";
import { searchConversations, toMarkdown, exportAll, fileName, download } from "../lib/history.js";
import { findSensitive, redact, restoreMarkers, summarize as summarizeFindings, isLocalProvider, compileTerms } from "../lib/redact.js";
import { DOC_TYPES, conversationBlocks, answerBlocks } from "../lib/docwriter.js";
import { highlightParts, mergeChunks } from "../lib/sourceview.js";
import { editAt, switchVersion, versionInfo, rebuildContent } from "../lib/branches.js";
import { readFileText, READABLE_ACCEPT, isReadable } from "../lib/fileread.js";
import { makeAttachment, composeWithAttachments, attachmentLabel, ATTACH_MAX_FILES } from "../lib/pagecontext.js";
import { ACTIONS, EXTRACT_SCRIPT, makeContext, contextLabel, composeUserContent, captureName, CAPTURE_CHAR_LIMIT } from "../lib/pagecontext.js";
import { ZONES, ENERGY_METHODS, SAEF_CLASSES, analogies, formatWh, formatG, formatRange, sumReports, modelSize } from "../lib/energy.js";

const api = globalThis.browser ?? globalThis.chrome;
const ext = () => globalThis.browser ?? globalThis.chrome; // résolu à l'appel (tests : API simulée après chargement)
const raf = (f) => (globalThis.requestAnimationFrame ? globalThis.requestAnimationFrame(f) : setTimeout(f, 16));
const caf = (id) => (globalThis.cancelAnimationFrame ? globalThis.cancelAnimationFrame(id) : clearTimeout(id));

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = el("textarea", { style: "position:fixed;opacity:0" });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    try {
      document.execCommand("copy");
    } finally {
      ta.remove();
    }
  }
}

export async function init() {
  const mode = new URLSearchParams(globalThis.location?.search ?? "").get("mode") || "sidebar";
  if (mode === "popup") document.body.classList.add("popup");
  hydrateIcons();
  const $ = (id) => document.getElementById(id);
  const ui = {
    top: $("top"),
    provider: $("provider"),
    model: $("model"),
    modelCustom: $("model-custom"),
    btnModels: $("btn-models"),
    messages: $("messages"),
    panel: $("panel"),
    status: $("status"),
    form: $("composer"),
    input: $("input"),
    send: $("send"),
    btnTools: $("btn-tools"),
    btnWeb: $("btn-web"),
    appTitle: $("app-title"),
    lockSlot: $("lock-slot"),
    contextSlot: $("context-slot"),
    redactSlot: $("redact-slot"),
    assistant: $("assistant"),
    meter: $("ctx-meter"),
    localBadge: $("local-badge"),
    attachSlot: $("attach-slot"),
    docFilterSlot: $("docfilter-slot"),
    btnAttach: $("btn-attach"),
    attachInput: $("attach-input"),
    slashMenu: $("slash-menu"),
    btnPage: $("btn-page"),
  };
  const services = createServices();
  const state = {
    cfg: await store.loadConfig(),
    conv: null,
    running: false,
    abort: null,
    toolViews: new Map(), // toolCallId -> vue de la carte d'outil
    pending: new Set(), // confirmations en attente
    stick: true,
    toolsReady: Promise.resolve(),
    panel: null,
    rateLimit: null, // { box, timer } : attente après un HTTP 429
    rlAuto: 0, // relances automatiques consécutives
  };

  const enabledProviders = () => state.cfg.providers.filter((p) => p.enabled !== false);
  const currentProvider = () => {
    const list = enabledProviders();
    return list.find((p) => p.id === ui.provider.value) ?? list[0] ?? null;
  };
  const openOptions = () => api?.runtime?.openOptionsPage?.();
  const setStatus = (t) => (ui.status.textContent = t || "");
  const patchSettings = async (p) => (state.cfg.settings = await store.saveSettings(p));

  // ---- Sélecteurs fournisseur / modèle ---------------------------------------------------------

  const CUSTOM = "__custom__";
  const getModel = () => (ui.model.value === CUSTOM ? "" : ui.model.value.trim());

  // Remplit la liste déroulante (modèles du fournisseur + modèle courant + saisie libre).
  function fillModelSelect(p, wanted) {
    clear(ui.model);
    const usableDefault = p.defaultModel && kindOf(p, p.defaultModel) === "chat" ? p.defaultModel : "";
    const all = [...new Set([wanted, usableDefault, ...chatModels(p)].filter(Boolean))];
    if (!all.length) ui.model.append(el("option", { value: "", text: "— aucun modèle —" }));
    for (const m of all) ui.model.append(el("option", { value: m, text: m }));
    ui.model.append(el("option", { value: CUSTOM, text: "Autre modèle…" }));
    ui.model.value = wanted || p.defaultModel || all[0] || "";
    ui.modelCustom.hidden = true;
  }

  // Modèle à proposer pour un fournisseur : le dernier utilisé, sinon son modèle par défaut, sinon le premier modèle
  // de génération de texte. Les modèles d'embeddings, de reranking, audio… ne sont jamais choisis automatiquement.
  function pickModel(p) {
    const cands = [state.cfg.settings.modelByProvider?.[p.id], p.defaultModel];
    return cands.find((m) => m && kindOf(p, m) === "chat") || chatModels(p)[0] || cands.find(Boolean) || "";
  }

  function renderModels(p) {
    if (!p) {
      clear(ui.model);
      ui.model.append(el("option", { value: "", text: "— aucun fournisseur —" }));
      return;
    }
    const fromConv = state.conv?.providerId === p.id && state.conv.model && kindOf(p, state.conv.model) === "chat" ? state.conv.model : "";
    fillModelSelect(p, fromConv || pickModel(p));
  }

  function renderSelectors() {
    queueMicrotask(updateLocalBadge);
    if (document.activeElement === ui.model || !ui.modelCustom.hidden) return; // ne pas écraser un choix en cours
    const list = enabledProviders();
    clear(ui.provider);
    for (const p of list) ui.provider.append(el("option", { value: p.id, text: `${p.blocked ? "⛔ " : ""}${p.name || p.baseUrl}`, title: p.blocked ? `Bloqué par votre organisation : ${p.blocked}` : "" }));
    const wanted = state.conv?.providerId ?? state.cfg.settings.activeProviderId;
    const active = list.find((p) => p.id === wanted) ?? list[0];
    if (active) ui.provider.value = active.id;
    renderModels(active);
  }

  // Interroge l'API (/models) et met à jour la liste mémorisée du fournisseur.
  async function fetchModels(p, { quiet = false } = {}) {
    if (!p?.baseUrl) return;
    try {
      const detailed = await listModelsDetailed(p);
      const models = detailed.map((m) => m.id);
      const modelKinds = Object.fromEntries(detailed.map((m) => [m.id, m.kind]));
      const cfg = await store.loadConfig();
      state.cfg.providers = cfg.providers.map((x) => (x.id === p.id ? { ...x, models, modelKinds } : x));
      await store.saveProviders(state.cfg.providers);
      if (currentProvider()?.id === p.id && ui.modelCustom.hidden) {
        const keep = getModel();
        const fresh = state.cfg.providers.find((x) => x.id === p.id) ?? { ...p, models };
        fillModelSelect(fresh, keep && kindOf(fresh, keep) === "chat" ? keep : pickModel(fresh));
      }
      if (!quiet) setStatus(`${models.length} modèle(s) disponible(s).`);
      return models;
    } catch (e) {
      if (!quiet) notice(describeError(e, p), "warn");
    }
  }

  const refreshModelsIfNeeded = (p) => (!p || p.models?.length ? undefined : fetchModels(p, { quiet: true }));

  async function commitModel(m) {
    const p = currentProvider();
    if (!p) return;
    if (state.conv) {
      state.conv.providerId = p.id;
      state.conv.model = m;
    }
    await patchSettings({ activeModel: m, modelByProvider: { ...state.cfg.settings.modelByProvider, [p.id]: m } });
  }

  // Modèle à proposer pour un fournisseur : celui de la conversation, sinon le dernier utilisé, sinon le défaut.
  const rememberedModel = (p) => (state.conv?.providerId === p.id && state.conv.model && kindOf(p, state.conv.model) === "chat" && state.conv.model) || pickModel(p);

  // Choix d'un fournisseur : la conversation et les réglages sont mis à jour AVANT tout nouveau rendu
  // (sinon l'ancien fournisseur de la conversation était ré-affiché), puis la liste de modèles est celle du
  // nouveau fournisseur, rechargée depuis son API si on ne la connaît pas encore.
  ui.provider.addEventListener("change", () => {
    queueMicrotask(updateLocalBadge);
    const p = currentProvider();
    if (!p) return;
    const needFetch = !p.models?.length && !!p.baseUrl;
    // La demande d'autorisation doit partir de façon synchrone depuis le changement.
    const perm =
      needFetch && api?.permissions?.request
        ? Promise.resolve(api.permissions.request({ origins: [originPattern(p.baseUrl)] })).catch(() => false)
        : Promise.resolve(true);
    const model = rememberedModel(p);
    if (state.conv) {
      state.conv.providerId = p.id;
      state.conv.model = model;
    }
    ui.modelCustom.hidden = true;
    renderModels(p);
    setStatus(needFetch ? "Chargement des modèles…" : `${p.name || p.baseUrl} : ${chatModels(p).length} modèle(s).`);
    if (state.conv?.messages.length) save();
    patchSettings({ activeProviderId: p.id, activeModel: model });
    if (needFetch) {
      perm.then((ok) => {
        if (ok === false) {
          setStatus("");
          return notice("Autorisation d'accès au serveur refusée : impossible de charger les modèles (saisie libre possible).", "warn");
        }
        return fetchModels(p);
      });
    }
  });
  ui.model.addEventListener("change", async () => {
    if (ui.model.value === CUSTOM) {
      ui.modelCustom.hidden = false;
      ui.modelCustom.value = "";
      ui.modelCustom.focus();
      return;
    }
    ui.modelCustom.hidden = true;
    await commitModel(ui.model.value);
    updateMeter();
  });
  ui.modelCustom.addEventListener("keydown", async (e) => {
    if (e.key === "Escape") {
      ui.modelCustom.hidden = true;
      renderModels(currentProvider());
    } else if (e.key === "Enter") {
      e.preventDefault();
      const m = ui.modelCustom.value.trim();
      const p = currentProvider();
      if (!m || !p) return;
      fillModelSelect(p, m);
      await commitModel(m);
    }
  });
  ui.btnModels.addEventListener("click", () => {
    const p = currentProvider();
    if (!p) return openOptions();
    // La demande de permission doit partir de façon synchrone depuis le clic.
    const perm = api?.permissions?.request
      ? Promise.resolve(api.permissions.request({ origins: [originPattern(p.baseUrl)] })).catch(() => false)
      : Promise.resolve(true);
    ui.btnModels.disabled = true;
    setStatus("Chargement des modèles…");
    perm
      .then((ok) => (ok === false ? notice("Autorisation d'accès au serveur refusée.", "warn") : fetchModels(p)))
      .finally(() => (ui.btnModels.disabled = false));
  });

  // ---- Affichage des messages -------------------------------------------------------------------

  const nearBottom = () => ui.messages.scrollHeight - ui.messages.scrollTop - ui.messages.clientHeight < 80;
  ui.messages.addEventListener("scroll", () => (state.stick = nearBottom()));
  const scrollDown = () => {
    if (state.stick) ui.messages.scrollTop = ui.messages.scrollHeight;
  };

  ui.messages.addEventListener("click", async (e) => {
    const btn = e.target.closest?.(".copy-btn");
    if (!btn) return;
    await copyText(btn.closest(".codeblock")?.querySelector("code")?.textContent ?? "");
    btn.textContent = "Copié";
    setTimeout(() => (btn.textContent = "Copier"), 1200);
  });

  function notice(text, kind = "") {
    const n = el("div", { class: `notice ${kind}` }, text);
    ui.messages.append(n);
    scrollDown();
    return n;
  }

  function showError(message, retry) {
    const box = el("div", { class: "error", role: "alert" }, el("div", {}, message));
    if (retry) box.append(el("button", { class: "btn small", type: "button", onclick: () => (box.remove(), retry()) }, "Réessayer"));
    ui.messages.append(box);
    scrollDown();
  }

  // ---- Limite de débit (HTTP 429) : attente, puis relance proposée -----------------------------------

  function clearRateLimit() {
    if (!state.rateLimit) return;
    clearInterval(state.rateLimit.timer);
    state.rateLimit.box.remove();
    state.rateLimit = null;
  }

  function showRateLimit(err, provider) {
    clearRateLimit();
    const s = state.cfg.settings;
    const configured = Math.max(1, Number(s.rateLimitWaitSec) || 180) * 1000;
    const serverAsked = Math.min(err.retryAfterMs || 0, 3600_000);
    const waitMs = Math.max(configured, serverAsked);
    const until = Date.now() + waitMs;
    const fmt = (ms) => {
      const t = Math.ceil(ms / 1000);
      return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
    };
    const countdown = el("div", { class: "rl-count" });
    const go = el("button", { class: "btn small primary", type: "button" }, "Relancer maintenant");
    const cancel = el("button", { class: "btn small", type: "button" }, "Annuler");
    const box = el(
      "div",
      { class: "notice warn ratelimit", role: "status" },
      el("div", {}, `Limite de requêtes atteinte${provider?.name ? ` chez ${provider.name}` : ""} (HTTP 429). ${serverAsked > configured ? `Le serveur demande d'attendre ${fmt(serverAsked)}.` : ""}`.trim()),
      countdown,
      el("div", { style: "display:flex;gap:6px;margin-top:6px" }, go, cancel)
    );
    const rl = { box, timer: 0 };
    state.rateLimit = rl;
    const fire = () => {
      clearRateLimit();
      retryTurn();
    };
    const tick = () => {
      const left = until - Date.now();
      if (left > 0) {
        countdown.textContent = `Mise en attente : relance possible dans ${fmt(left)}.`;
        return;
      }
      clearInterval(rl.timer);
      if (s.rateLimitAutoRetry && state.rlAuto < 3) {
        state.rlAuto++;
        countdown.textContent = "Délai écoulé : relance automatique…";
        return fire();
      }
      countdown.textContent = "Délai écoulé. Vous pouvez relancer la question.";
      go.textContent = "Relancer";
    };
    go.addEventListener("click", fire);
    cancel.addEventListener("click", clearRateLimit);
    ui.messages.append(box);
    tick();
    rl.timer = setInterval(tick, 1000);
    scrollDown();
  }

  function renderWelcome() {
    clearRateLimit();
    clear(ui.messages);
    const noProvider = enabledProviders().length === 0;
    ui.messages.append(
      el(
        "div",
        { class: "welcome" },
        el("h2", {}, noProvider ? "Bienvenue" : "Comment puis-je vous aider ?"),
        el("p", {}, noProvider ? "Ajoutez d'abord un fournisseur IA : URL de l'API et token." : "Posez une question. Les outils MCP et les bases RAG se gèrent depuis le bouton « Outils »."),
        noProvider ? el("button", { class: "btn primary", type: "button", onclick: openOptions }, "Configurer un fournisseur") : null
      )
    );
  }

  function userBubble(msg) {
    const bubble = el("div", { class: "bubble" }, msg.display ?? msg.content);
    if (msg.context) {
      const c = msg.context;
      const label = contextLabel({ ...c, text: { length: c.sent ?? c.chars } });
      bubble.append(
        c.url
          ? el("a", { class: "ctx-ref", href: c.url, target: "_blank", rel: "noopener noreferrer", title: c.url }, label)
          : el("span", { class: "ctx-ref" }, label)
      );
    }
    for (const a of msg.attachments ?? []) bubble.append(el("span", { class: "ctx-ref" }, attachmentLabel({ ...a, text: { length: a.sent ?? a.chars } })));
    if (msg.redacted) bubble.append(el("span", { class: "ctx-ref redacted-ref", title: "Ces valeurs ont été remplacées par des marqueurs dans ce qui a été envoyé au fournisseur." }, `🛡️ ${msg.redacted} donnée(s) masquée(s) à l'envoi`));
    const node = el("div", { class: "msg user" }, bubble);
    const index = state.conv?.messages.indexOf(msg) ?? -1;
    if (index >= 0) node.append(userActions(msg, index, node));
    ui.messages.append(node);
    scrollDown();
    return node;
  }

  // ---- Modifier une question et relancer (feature 025) -------------------------------------------------

  function userActions(msg, i, node) {
    const row = el("div", { class: "msg-actions user-actions" });
    const info = versionInfo(state.conv, i);
    if (info) {
      const go = (k) => {
        if (state.running) return;
        switchVersion(state.conv, i, k);
        renderConversation();
        save();
        $(`#ver-${i}`)?.focus();
      };
      row.append(
        el("button", { class: "iconbtn", type: "button", title: "Version précédente", "aria-label": "Version précédente de cette question", disabled: info.current === 0, onclick: () => go(info.current - 1) }, "‹"),
        el("span", { class: "versions", id: `ver-${i}`, tabindex: "-1", "aria-label": `Version ${info.current + 1} sur ${info.total}` }, `${info.current + 1}/${info.total}`),
        el("button", { class: "iconbtn", type: "button", title: "Version suivante", "aria-label": "Version suivante de cette question", disabled: info.current === info.total - 1, onclick: () => go(info.current + 1) }, "›")
      );
    }
    row.append(el("button", { class: "iconbtn", type: "button", title: "Modifier et relancer", "aria-label": "Modifier cette question et relancer", onclick: () => !state.running && startEdit(msg, i, node) }, icon("edit", 14)));
    return row;
  }

  function startEdit(msg, i, node) {
    const area = el("textarea", { class: "edit-box", rows: 3, "aria-label": "Question modifiée" });
    area.value = msg.display ?? msg.content;
    const cancel = () => renderConversation();
    const submitEdit = async () => {
      const t = area.value.trim();
      if (!t) return area.focus();
      await editAndResend(msg, i, t);
    };
    area.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        submitEdit();
      } else if (e.key === "Escape") {
        e.preventDefault();
        cancel();
      }
    });
    node.replaceChildren(
      el(
        "div",
        { class: "bubble editing" },
        area,
        msg.suffix ? el("p", { class: "hint" }, "Le contexte joint (page, fichiers) d'origine sera renvoyé avec la question modifiée.") : null,
        el("div", { class: "row" }, el("button", { class: "btn small primary", type: "button", onclick: submitEdit }, "Envoyer"), el("button", { class: "btn small", type: "button", onclick: cancel }, "Annuler"))
      )
    );
    area.focus();
  }

  async function editAndResend(orig, i, text) {
    const provider = currentProvider();
    const model = getModel();
    if (!provider || !model) return notice("Choisissez un fournisseur et un modèle.", "warn");
    const msg = { role: "user", content: rebuildContent(orig, text), ts: Date.now() };
    for (const k of ["context", "attachments", "suffix"]) if (orig[k]) msg[k] = orig[k];
    if (orig.suffix) msg.display = text;
    if (!(await guardAndRedact(msg, text, provider))) return;
    editAt(state.conv, i, msg);
    if (i === 0) state.conv.title = text.replace(/\s+/g, " ").slice(0, 60);
    renderConversation();
    state.stick = true;
    await save();
    await runTurn(provider, model);
  }

  /** Contrôles avant envoi : assistant confidentiel (023), données sensibles (014/022). false = ne rien envoyer. */
  async function guardAndRedact(msg, text, provider) {
    const eff = effectiveSettings(state.cfg.settings);
    if (provider.blocked) {
      // Stratégie de l'organisation (feature 035)
      notice(`« ${provider.name} » est bloqué par votre organisation (${provider.blocked}) : rien n'a été envoyé. Choisissez un autre fournisseur.`, "warn");
      return false;
    }
    if (eff.localOnly && !isLocalProvider(provider)) {
      const who = activeAssistant(state.cfg.settings) ? `L'assistant « ${activeAssistant(state.cfg.settings).name} » est confidentiel` : "Votre organisation impose le mode confidentiel";
      notice(`${who} : choisissez un fournisseur local (Ollama, LM Studio… sur cet ordinateur ou le réseau privé). « ${provider.name} » est distant : rien n'a été envoyé.`, "warn");
      return false;
    }
    if (eff.ragStrict && !eff.ragCollectionIds?.length) {
      // Documents uniquement (feature 036) : sans collection, rien à consulter
      notice("Mode « documents uniquement » : cochez au moins une collection dans le panneau Outils, ou désactivez ce mode. Rien n'a été envoyé.", "warn");
      return false;
    }
    if (state.askingRedaction) return false;
    state.askingRedaction = true;
    const decision = await redactionDecision(msg.content, provider).finally(() => (state.askingRedaction = false));
    if (decision === "cancel") return false;
    if (decision === "mask") {
      state.conv.redactions ??= {};
      const r = redact(msg.content, state.conv.redactions, findSensitive(msg.content, { terms: userTerms() }));
      msg.content = r.text;
      msg.redacted = r.count;
      msg.display ??= text;
    }
    return true;
  }

  function toolCard(tc) {
    const def = services.registry.list().find((d) => d.wireName === tc.name);
    const label = def ? `${def.sourceName} · ${def.name}` : tc.name;
    const status = el("span", { class: "tc-status pending" }, "en attente");
    const hasArgs = tc.arguments && Object.keys(tc.arguments).length;
    const approval = el("div", { class: "tc-approval", hidden: true });
    const resultLabel = el("div", { class: "tc-label", hidden: true }, "Résultat");
    const result = el("pre", { class: "tc-result", hidden: true });
    const root = el(
      "details",
      { class: "toolcard" },
      el("summary", {}, icon("tool", 14), el("span", { class: "tc-name", title: label }, label), status),
      approval,
      el("div", { class: "tc-label" }, "Arguments"),
      el("pre", { class: "tc-args" }, hasArgs ? JSON.stringify(tc.arguments, null, 2) : "(aucun argument)"),
      resultLabel,
      result
    );
    const view = {
      root,
      status: "pending",
      setStatus(kind, text) {
        view.status = kind;
        status.className = `tc-status ${kind}`;
        status.textContent = text;
      },
      setResult(text, isError) {
        const shown = text.length > 4000 ? text.slice(0, 4000) + "\n[… affichage tronqué]" : text;
        result.textContent = shown;
        result.hidden = resultLabel.hidden = false;
        if (/^L'utilisateur a refusé/.test(text)) view.setStatus("error", "refusé");
        else if (/^Annulé/.test(text)) view.setStatus("error", "annulé");
        else view.setStatus(isError ? "error" : "ok", isError ? "erreur" : "terminé");
      },
      ask() {
        return new Promise((resolve) => {
          const entry = { cancel: () => finish("deny") };
          const finish = (decision) => {
            if (!state.pending.delete(entry)) return;
            approval.hidden = true;
            if (decision === "deny") view.setStatus("error", "refusé");
            else view.setStatus("running", "autorisé");
            resolve(decision);
          };
          state.pending.add(entry);
          root.open = true;
          approval.hidden = false;
          clear(approval).append(
            el("div", { class: "tc-ask" }, "Autoriser l'exécution de cet outil ?"),
            el(
              "div",
              { class: "tc-buttons" },
              el("button", { class: "btn primary small", type: "button", onclick: () => finish("allow") }, "Autoriser"),
              def?.noAlways
                ? null
                : el("button", { class: "btn small", type: "button", title: "Ne plus demander pour cet outil", onclick: () => finish("always") }, "Toujours autoriser"),
              el("button", { class: "btn danger small", type: "button", onclick: () => finish("deny") }, "Refuser")
            )
          );
          view.setStatus("pending", "confirmation requise");
          scrollDown();
        });
      },
    };
    state.toolViews.set(tc.id, view);
    return view;
  }

  function assistantView() {
    const reasoningBody = el("div", { class: "reasoning-body" });
    const reasoningBox = el("details", { class: "reasoning", hidden: true }, el("summary", {}, "Raisonnement"), reasoningBody);
    const body = el("div", { class: "bubble md" });
    const calls = el("div", { class: "toolcalls" });
    const actions = el("div", { class: "msg-actions" });
    const energySlot = el("div", { class: "energy-slot" });
    const sourcesSlot = el("div", { class: "sources-slot" });
    const groundingSlot = el("div", { class: "grounding-slot" });
    const costSlot = el("div", { class: "cost-slot" });
    const root = el("div", { class: "msg assistant empty" }, reasoningBox, body, calls, sourcesSlot, groundingSlot, energySlot, costSlot, actions);
    ui.messages.append(root);
    let sources = null;
    let text = "";
    let reasoning = "";
    let frame = 0;
    let live = true;

    const paint = () => {
      frame = 0;
      const split = splitThink(text);
      const r = [reasoning, split.reasoning].filter(Boolean).join("\n\n");
      if (r) {
        reasoningBox.hidden = false;
        reasoningBody.textContent = r;
      }
      body.replaceChildren(renderMarkdown(split.text, document));
      if (sources && !live) linkCitations(body, sources, sourcesSlot);
      if (!live) unmaskIn(body);
      if (!live) addTableTools(body); // feature 039
      body.classList.toggle("typing", live && !!split.text);
      root.classList.toggle("empty", !split.text && !r && !calls.children.length);
      scrollDown();
    };
    const schedule = () => {
      if (!frame) frame = raf(paint);
    };

    const view = {
      root,
      get text() {
        return splitThink(text).text;
      },
      appendText(d) {
        text += d;
        schedule();
      },
      appendReasoning(d) {
        reasoning += d;
        schedule();
      },
      set(msg) {
        text = msg.content || "";
        reasoning = msg.reasoning || "";
        paint();
      },
      addToolCalls(tcs) {
        for (const tc of tcs) calls.append(toolCard(tc).root);
        paint();
      },
      setEnergy(report) {
        energySlot.replaceChildren(energyView(report));
      },
      setCost(cost) {
        costSlot.replaceChildren(cost ? costView(cost) : "");
      },
      setGrounding(g) {
        groundingSlot.replaceChildren(g ? groundingView(g) : "");
      },
      setSources(list) {
        sources = Array.isArray(list) && list.length ? list : null;
        sourcesSlot.replaceChildren(sources ? sourcesView(sources) : "");
        paint();
      },
      end(msg) {
        live = false;
        if (msg) {
          text = msg.content ?? text;
          reasoning = msg.reasoning ?? reasoning;
        }
        if (frame) caf(frame);
        paint();
        if (msg?.grounding) groundingSlot.replaceChildren(groundingView(msg.grounding)); // refus local (feature 036)
        actions.append(
          el("button", { class: "btn small", type: "button", title: "Copier la réponse", onclick: () => copyText(view.text) }, icon("copy", 13), "Copier"),
          el("button", { class: "btn small mail-btn", type: "button", title: "Envoyer cette réponse par e-mail", onclick: () => toggleMailForm(view, msg) }, icon("mail", 13), "E-mail"),
          exportMenu(() => {
            const m = msg ?? { content: view.text };
            return { title: `Réponse — ${state.conv?.title ?? "conversation"}`, blocks: answerBlocks(m), name: state.conv ?? { title: "reponse" } };
          }, "cette réponse")
        );
      },
    };
    return view;
  }

  // ---- Export en document (feature 032) ----------------------------------------------------------------

  /** Menu « Exporter » : OpenDocument, Word (et Markdown pour une conversation entière). */
  function exportMenu(getDoc, what, markdown = null) {
    const item = (label, fn) => el("button", { class: "btn small", type: "button", role: "menuitem", title: `Exporter ${what} en ${label}`, onclick: fn }, label);
    const menu = el("details", { class: "export-menu" }, el("summary", { class: "btn small", title: `Exporter ${what}`, "aria-label": `Exporter ${what}` }, icon("download", 13), "Exporter"));
    const list = el("div", { class: "export-items", role: "menu" });
    if (markdown) list.append(item("Markdown", markdown));
    for (const [ext, t] of Object.entries(DOC_TYPES))
      list.append(
        item(t.label, () => {
          const d = getDoc();
          const bytes = t.make({ title: d.title, blocks: d.blocks });
          const url = URL.createObjectURL(new Blob([bytes], { type: t.mime }));
          const a = el("a", { href: url, download: fileName(d.name, ext) });
          document.body.append(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 10000);
          menu.open = false;
        })
      );
    menu.append(list);
    return menu;
  }

  // ---- Envoi par e-mail (messagerie de l'utilisateur, lien mailto:) ------------------------------------

  const openExternal = (url) => {
    if (globalThis.__AICHAT_OPEN_URL__) return globalThis.__AICHAT_OPEN_URL__(url); // tests
    // Un onglet : une messagerie web (Gmail, Outlook.com…) s'y ouvre ; une application ferme l'onglet vide.
    Promise.resolve(api?.tabs?.create?.({ url }))
      .then((t) => t ?? Promise.reject(new Error("tabs indisponible")))
      .catch(() => {
        const a = el("a", { href: url, target: "_blank", rel: "noopener" });
        document.body.append(a);
        a.click();
        a.remove();
      });
  };

  function questionFor(msg) {
    const list = state.conv?.messages ?? [];
    for (let i = list.indexOf(msg) - 1; i >= 0; i--) if (list[i].role === "user") return list[i].display ?? list[i].content;
    return "";
  }

  function toggleMailForm(view, msg) {
    const existing = view.root.querySelector(".mail-form");
    if (existing) return existing.remove();
    const question = msg ? questionFor(msg) : "";
    const answer = view.text;
    const to = el("input", { type: "text", value: state.cfg.settings.emailLastTo || "", placeholder: "destinataire@exemple.fr, autre@exemple.fr", autocomplete: "email", "aria-label": "Destinataires" });
    const cc = el("input", { type: "text", placeholder: "Copie (facultatif)", autocomplete: "email", "aria-label": "Copie" });
    const subject = el("input", { type: "text", value: suggestSubject(question, answer), "aria-label": "Objet" });
    const withQ = el("input", { type: "checkbox", checked: !!question });
    const body = el("textarea", { rows: 6, "aria-label": "Texte du message" });
    body.value = composeBody({ question, answer, includeQuestion: !!question });
    withQ.addEventListener("change", () => (body.value = composeBody({ question, answer, includeQuestion: withQ.checked })));
    const msgLine = el("div", { class: "hint mail-status", role: "status" });
    const open = el("button", { class: "btn small primary", type: "button" }, icon("mail", 13), "Ouvrir dans ma messagerie");
    open.addEventListener("click", async () => {
      const t = parseAddresses(to.value);
      const c = parseAddresses(cc.value);
      const bad = [...t.invalid, ...c.invalid];
      if (bad.length) return (msgLine.textContent = `Adresse invalide : ${bad.join(", ")}`);
      let url;
      try {
        url = buildMailto({ to: t.valid, cc: c.valid, subject: subject.value, body: body.value });
      } catch (e) {
        return (msgLine.textContent = e.message);
      }
      if (url.length > MAILTO_SAFE_LENGTH) {
        // Texte long : certaines messageries tronquent le lien. Le texte complet est copié pour être collé.
        await copyText(body.value);
        url = buildMailto({ to: t.valid, cc: c.valid, subject: subject.value, body: "[Texte copié dans le presse-papiers : collez-le ici (Ctrl+V).]" });
        msgLine.textContent = "Texte long : il a été copié dans le presse-papiers, collez-le dans le message qui s'ouvre.";
      } else msgLine.textContent = "Brouillon ouvert dans votre messagerie : vérifiez-le puis cliquez sur Envoyer.";
      if (t.valid.length) patchSettings({ emailLastTo: t.valid.join(", ") });
      openExternal(url);
    });
    const form = el(
      "div",
      { class: "mail-form" },
      el("label", {}, "À", to),
      el("label", {}, "Cc", cc),
      el("label", {}, "Objet", subject),
      el("label", { class: "check" }, withQ, "Inclure ma question"),
      body,
      el(
        "div",
        { class: "mail-actions" },
        open,
        el("button", { class: "btn small", type: "button", onclick: () => (copyText(body.value), (msgLine.textContent = "Texte copié.")) }, icon("copy", 13), "Copier le texte"),
        el("button", { class: "btn small", type: "button", onclick: () => form.remove() }, "Annuler")
      ),
      msgLine,
      el("p", { class: "hint" }, "L'extension n'envoie rien elle-même : votre messagerie s'ouvre avec ce brouillon, vous gardez la main sur l'envoi.")
    );
    view.root.append(form);
    to.focus();
  }

  // ---- Citations cliquables ------------------------------------------------------------------------
  // Les « [n] » de la réponse qui correspondent à une source du tour deviennent des boutons ; un clic ouvre
  // la liste « Sources » sur la source n (document, collection, page, extrait, lien d'origine).

  const CITE = /\[(\d{1,3}(?:\s*[,;]\s*\d{1,3})*)\]/g;

  function sourceLabel(src) {
    return [src.docName, src.collectionName, src.page ? `p. ${src.page}` : ""].filter(Boolean).join(" · ");
  }

  function sourcesView(list) {
    const items = list.map((src) =>
      el(
        "details",
        { class: "source", "data-n": String(src.n) },
        el("summary", {}, el("span", { class: "cite-n" }, `[${src.n}]`), " ", sourceLabel(src)),
        el(
          "div",
          { class: "source-body" },
          src.url ? el("a", { href: src.url, target: "_blank", rel: "noopener noreferrer", class: "source-link" }, src.url) : null,
          el("blockquote", {}, ...markParts(src.text, src.query)),
          src.docId ? el("button", { class: "btn small", type: "button", onclick: () => openDocument(src) }, "Voir dans le document") : null
        )
      )
    );
    return el("details", { class: "sources" }, el("summary", {}, `Sources (${list.length})`), ...items);
  }

  function openSource(slot, n) {
    const box = slot.querySelector("details.sources");
    if (!box) return;
    box.open = true;
    for (const d of box.querySelectorAll("details.source")) {
      const hit = d.dataset.n === String(n);
      if (hit) d.open = true;
      d.classList.toggle("highlight", hit);
      if (hit) d.scrollIntoView({ block: "nearest" });
    }
  }

  function linkCitations(root, list, slot) {
    const known = new Set(list.map((x) => x.n));
    const NF = document.defaultView?.NodeFilter ?? { SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2 };
    const walker = document.createTreeWalker(root, NF.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement?.closest("pre, code, a, button") ? NF.FILTER_REJECT : NF.FILTER_ACCEPT),
    });
    const nodes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (/\[\d/.test(n.data)) nodes.push(n);
    for (const node of nodes) {
      const frag = document.createDocumentFragment();
      let last = 0;
      for (const m of node.data.matchAll(CITE)) {
        const nums = m[1].split(/\s*[,;]\s*/).map(Number);
        if (!nums.every((x) => known.has(x))) continue;
        frag.append(node.data.slice(last, m.index), "[");
        nums.forEach((x, i) => {
          if (i) frag.append(", ");
          const src = list.find((y) => y.n === x);
          frag.append(el("button", { class: "cite", type: "button", title: sourceLabel(src), "aria-label": `Source ${x} : ${sourceLabel(src)}`, "data-n": String(x), onclick: () => openSource(slot, x) }, String(x)));
        });
        frag.append("]");
        last = m.index + m[0].length;
      }
      if (!last) continue;
      frag.append(node.data.slice(last));
      node.replaceWith(frag);
    }
  }

  // ---- Indicateur énergie / CO2 ---------------------------------------------------------------------

  /** Suggestion d'un modèle plus léger après une question simple (feature 029) ; jamais appliquée sans clic. */
  function lighterHint(report) {
    const msgs = state.conv?.messages ?? [];
    const li = msgs.findLastIndex((m) => m.role === "user");
    if (li < 0) return null;
    const q = msgs[li];
    const usedTools = msgs.slice(li + 1).some((m) => m.role === "tool" || m.toolCalls?.length);
    const sug = lighterModel({ model: report.model ?? getModel(), models: currentProvider()?.models ?? [], question: q.display ?? q.content, hadContext: !!(q.context || q.attachments?.length), usedTools, sizeOf: modelSize });
    if (!sug) return null;
    const node = el(
      "p",
      { class: "energy-hint" },
      `🌱 Pour une question simple comme celle-ci, « ${sug.model} » consommerait ≈ ${sug.ratio} fois moins d'énergie. `,
      el(
        "button",
        {
          class: "btn small",
          type: "button",
          onclick: async () => {
            await commitModel(sug.model);
            renderSelectors();
            node.replaceChildren(`Modèle « ${sug.model} » choisi pour les prochaines questions.`);
          },
        },
        "Utiliser ce modèle"
      )
    );
    return node;
  }

  // ---- Coût (feature 040), citations (feature 036), tableaux (feature 039) --------------------------------

  function costView(c) {
    const all = (state.conv?.messages ?? []).map((m) => m.cost?.eur).filter(Number.isFinite);
    const total = all.reduce((a, b) => a + b, 0);
    return el(
      "p",
      { class: "cost", title: `${c.inputTokens.toLocaleString("fr-FR")} tokens envoyés, ${c.outputTokens.toLocaleString("fr-FR")} générés${c.estimated ? " (en partie estimés d'après la longueur du texte)" : ""}, selon les tarifs saisis pour ce fournisseur.` },
      `💶 ≈ ${formatEur(c.eur)}${c.estimated ? " (estimé)" : ""}${all.length > 1 ? ` · conversation ≈ ${formatEur(total)}` : ""}`
    );
  }

  function groundingView(g) {
    if (g.noSource) return el("p", { class: "grounding ok" }, "📚 Mode documents uniquement : aucun extrait pertinent, la question n'a pas été envoyée au modèle.");
    const n = g.uncited?.length ?? 0;
    const bad = g.invalid ?? [];
    if (!n && !bad.length) return el("p", { class: "grounding ok" }, "📚 Mode documents uniquement : chaque phrase cite une source.");
    return el(
      "details",
      { class: "grounding warn" },
      el("summary", {}, `⚠ ${n ? `${n} phrase${n > 1 ? "s" : ""} sans source` : ""}${n && bad.length ? " · " : ""}${bad.length ? `renvoi${bad.length > 1 ? "s" : ""} vers une source inexistante : ${bad.map((x) => `[${x}]`).join(", ")}` : ""}`),
      n ? el("ul", {}, ...g.uncited.map((t) => el("li", {}, t))) : null,
      el("p", { class: "hint" }, "Ces affirmations ne renvoient à aucun extrait de vos documents : vérifiez-les avant de les réutiliser.")
    );
  }

  /** Sous chaque tableau d'une réponse terminée : export CSV, ODS, XLSX (fichier local). */
  function addTableTools(body) {
    [...body.querySelectorAll("table")].forEach((table, i) => {
      const n = i + 1;
      const bar = el("div", { class: "table-tools", role: "group", "aria-label": `Exporter le tableau ${n}` }, el("span", { class: "hint" }, "Tableau →"));
      for (const [ext, t] of Object.entries(SHEET_TYPES))
        bar.append(
          el(
            "button",
            {
              class: "btn small",
              type: "button",
              title: `Exporter le tableau ${n} en ${t.label}`,
              onclick: () => {
                const bytes = t.make(rowsFromTable(table), { name: `Tableau ${n}` });
                const url = URL.createObjectURL(new Blob([bytes], { type: t.mime }));
                const a = el("a", { href: url, download: fileName({ title: `${state.conv?.title || "tableau"} - tableau ${n}` }, ext) });
                document.body.append(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 10000);
              },
            },
            t.label
          )
        );
      (table.closest(".table-wrap") ?? table).after(bar);
    });
  }

  function energyView(r) {
    const whTxt = formatRange(r.wh, formatWh);
    const gTxt = formatRange(r.g, formatG);
    const an = analogies(r.wh.mid, r.g.mid);
    const zone = ZONES[r.zone];
    const total = sumReports((state.conv?.messages ?? []).map((m) => m.energy));
    const size = r.size
      ? `modèle de ≈ ${r.size.total.toLocaleString("fr-FR")} milliards de paramètres${r.size.active !== r.size.total ? ` (${r.size.active.toLocaleString("fr-FR")} actifs)` : ""}`
      : "taille du modèle non publiée : fourchette entre un modèle moyen (20 milliards de paramètres) et très grand (400 milliards)";
    const li = (t) => el("li", {}, t);
    const methodName = r.source === "provider" ? r.providerName || "fournisseur" : (ENERGY_METHODS[r.method] ?? ENERGY_METHODS.ecologits).short;
    const methodLine =
      r.source === "provider"
        ? ""
        : r.method === "saef"
          ? `Méthode SAEF (SOMA AI) : ${SAEF_CLASSES[r.saefClass]?.label ?? "classe inconnue"}, ${SAEF_CLASSES[r.saefClass]?.low.toLocaleString("fr-FR")} à ${SAEF_CLASSES[r.saefClass]?.high.toLocaleString("fr-FR")} Wh par 1 000 tokens générés, refroidissement compris. Seules les cartes graphiques sont comptées, ce qui sous-estime le serveur entier.`
          : "Méthode EcoLogits : GPU + reste du serveur + refroidissement du centre de données (PUE 1,2).";
    return el(
      "details",
      { class: "energy" },
      el("summary", { title: "Estimation de l'électricité consommée par le centre de données pour cette réponse" }, `⚡ ${whTxt} · ${gTxt} (${methodName}) — comme ${an[0]}`),
      el(
        "div",
        { class: "energy-body" },
        el(
          "ul",
          {},
          li(`Énergie : ${whTxt}${r.source === "provider" ? ` (calculée par ${r.providerName || "le fournisseur"})` : " (estimation)"}.`),
          li(
            r.co2Source === "provider"
              ? `Émissions : ${gTxt} (calculées par ${r.providerName || "le fournisseur"}).`
              : `Émissions : ${gTxt}, avec l'électricité ${zone ? `« ${zone.label} » (≈ ${zone.g} g CO₂e/kWh)` : "moyenne"}.`
          ),
          li(`C'est comparable à : ${an.join(" ; ")}.`),
          li(
            `Calcul : ${r.tokens.toLocaleString("fr-FR")}${r.tokensEstimated ? " (estimés d'après la longueur du texte)" : ""} tokens générés, ${size}. ` + methodLine
          ),
          total.n > 1 ? li(`Toute la conversation : ≈ ${formatWh(total.wh)} · ≈ ${formatG(total.g)} (${total.n} réponses).`) : null
        ),
        el(
          "p",
          { class: "hint" },
          "Ordre de grandeur, à un facteur 2 ou 3 près. Ne comprend ni votre appareil, ni le réseau, ni l'entraînement du modèle, ni la fabrication du matériel. Zone électrique réglable dans Paramètres → Général."
        )
      )
    );
  }

  function refreshActions() {
    for (const b of ui.messages.querySelectorAll(".regen")) b.remove();
    if (state.running) return;
    const all = ui.messages.querySelectorAll(".msg.assistant .msg-actions");
    const last = all[all.length - 1];
    if (last) last.append(el("button", { class: "btn small regen", type: "button", title: "Régénérer la réponse", onclick: regenerate }, icon("refresh", 13), "Régénérer"));
  }

  function renderConversation() {
    clearRateLimit();
    clear(ui.messages);
    state.toolViews.clear();
    const msgs = state.conv?.messages ?? [];
    if (!msgs.length) return renderWelcome();
    const sum = state.conv.summary;
    msgs.forEach((m, i) => {
      if (sum?.upTo === i)
        ui.messages.append(
          el(
            "details",
            { class: "summary-note" },
            el("summary", {}, `📝 Les ${i} messages ci-dessus sont résumés pour le modèle (limite de contexte)`),
            el("div", { class: "summary-body" }, sum.text)
          )
        );
      renderMessage(m);
    });
    for (const v of state.toolViews.values()) if (v.status === "pending") v.setStatus("error", "interrompu");
    refreshActions();
    state.stick = true;
    scrollDown();
    updateMeter();
  }

  function renderMessage(m) {
    {
      if (m.role === "user") userBubble(m);
      else if (m.role === "assistant") {
        const v = assistantView();
        v.set(m);
        if (m.toolCalls?.length) v.addToolCalls(m.toolCalls);
        v.end(m);
        if (m.sources?.length) v.setSources(m.sources);
        if (m.energy?.wh && state.cfg.settings.showEnergy !== false) v.setEnergy(m.energy);
        if (m.cost) v.setCost(m.cost);
        if (m.grounding) v.setGrounding(m.grounding);
      } else if (m.role === "tool") state.toolViews.get(m.toolCallId)?.setResult(m.display ?? m.content, m.isError);
    }
  }

  // ---- Persistance --------------------------------------------------------------------------------

  let saving = Promise.resolve();
  const save = () =>
    (saving = saving
      .then(async () => {
        updateMeter();
        if (!state.conv) return;
        await store.saveConversation(state.conv);
        await store.setLastConversationId(state.conv.id);
      })
      .catch((e) => console.warn("Sauvegarde impossible", e)));

  // ---- Exécution d'un tour -----------------------------------------------------------------------

  let current = null;
  const viewByMsg = new WeakMap(); // message assistant -> sa vue (pour y accrocher le bilan énergie)
  function onEvent(ev) {
    switch (ev.type) {
      case "assistant-start":
        current = assistantView();
        break;
      case "text":
        current?.appendText(ev.delta);
        break;
      case "reasoning":
        current?.appendReasoning(ev.delta);
        break;
      case "assistant-end": {
        const m = ev.message;
        if (current) {
          viewByMsg.set(m, current);
          if (m.toolCalls?.length) current.addToolCalls(m.toolCalls);
          current.end(m);
          if (!m.content && !m.toolCalls?.length && !m.reasoning) current.root.remove();
        }
        save();
        break;
      }
      case "tool-start":
        state.toolViews.get(ev.toolCall.id)?.setStatus("running", "exécution…");
        setStatus(`Outil en cours : ${ev.def?.name ?? ev.toolCall.name}`);
        break;
      case "protected":
        notice(`Masqué avant l'envoi au modèle : ${ev.count} valeur(s) dans ${ev.what}.`);
        break;
      case "tool-result":
        state.toolViews.get(ev.message.toolCallId)?.setResult(ev.message.display ?? ev.message.content, ev.message.isError);
        setStatus("Génération en cours…");
        save();
        break;
      case "sources": {
        const names = [...new Set(ev.results.map((r) => `${r.docName} (${r.collectionName})`))];
        notice(`Sources injectées : ${names.join(", ")}`);
        break;
      }
      case "citations": {
        const v = (ev.message && viewByMsg.get(ev.message)) || current;
        if (v?.root.isConnected) v.setSources(ev.sources);
        save();
        break;
      }
      case "warning":
        notice(ev.message, "warn");
        break;
      case "grounding": {
        const v = (ev.message && viewByMsg.get(ev.message)) || current;
        if (v?.root.isConnected) v.setGrounding(ev.grounding);
        save();
        break;
      }
      case "cost": {
        // Coût seul (indicateur énergie masqué) : compté dans le bilan et le budget en euros (feature 040)
        recordUsage({ eur: ev.cost.eur, providerName: ev.providerName, model: ev.model });
        const v = (ev.message && viewByMsg.get(ev.message)) || current;
        if (v?.root.isConnected) v.setCost(ev.cost);
        save();
        break;
      }
      case "energy": {
        const s = state.cfg.settings;
        recordUsage(ev.report); // bilan cumulé (020), budgets énergie (029) et euros (040)
        const v = (ev.message && viewByMsg.get(ev.message)) || current;
        if (v?.root.isConnected) {
          v.setEnergy(ev.report);
          if (ev.message?.cost) v.setCost(ev.message.cost);
          const hint = s.energySuggest !== false && lighterHint(ev.report);
          if (hint) v.root.querySelector(".energy")?.after(hint);
        }
        save();
        break;
      }
      default:
        break;
    }
  }

  /** Enregistre énergie et coût d'une réponse ; alertes des budgets mensuels (énergie, euros). */
  function recordUsage(report) {
    const s = state.cfg.settings;
    store.recordEnergy(report, new Date(), s.energyBudgetWh, s.costBudgetEur).then(({ alerts, monthWh, costAlerts = [], monthEur = 0 }) => {
      for (const t of alerts)
        notice(`Budget énergie : ${Math.round(t * 100)} % atteints ce mois-ci (≈ ${formatWh(monthWh)} sur ${formatWh(s.energyBudgetWh)}). Rien n'est bloqué ; détail dans Paramètres → Énergie.`, t >= 1 ? "warn" : "");
      for (const t of costAlerts)
        notice(`Budget mensuel : ${Math.round(t * 100)} % atteints (≈ ${formatEur(monthEur)} sur ${formatEur(s.costBudgetEur)}). Rien n'est bloqué ; détail dans Paramètres → Énergie.`, t >= 1 ? "warn" : "");
    });
  }

  function requestApproval({ toolCall }) {
    const v = state.toolViews.get(toolCall.id);
    return v ? v.ask() : Promise.resolve("deny");
  }

  function setBusy(b) {
    state.running = b;
    clear(ui.send).append(icon(b ? "stop" : "send"), el("span", { class: "sr" }, b ? "Arrêter" : "Envoyer"));
    ui.send.title = b ? "Arrêter (Échap)" : "Envoyer (Entrée)";
    ui.send.classList.toggle("stop", b);
    ui.messages.setAttribute("aria-busy", String(b));
    // Annonce sobre pour les lecteurs d'écran (pas de lecture jeton par jeton du flux)
    const sr = document.getElementById("sr-announce");
    if (sr && state.announced !== b) sr.textContent = b ? "Réponse en cours…" : state.announced === undefined ? "" : "Réponse terminée.";
    state.announced = b;
    setStatus(b ? "Génération en cours…" : "");
    if (b) for (const x of ui.messages.querySelectorAll(".regen")) x.remove();
  }

  function stop() {
    state.abort?.abort();
    for (const p of [...state.pending]) p.cancel();
  }

  async function runTurn(provider, model) {
    clearRateLimit();
    setBusy(true);
    state.abort = new AbortController();
    const settings = effectiveSettings(state.cfg.settings); // assistant actif (feature 016)
    const strict = settings.ragStrict && settings.ragCollectionIds.length ? { collectionNames: await collectionNames(settings.ragCollectionIds) } : null; // feature 036
    const retrieve =
      (settings.ragAutoInject || strict) && settings.ragCollectionIds.length
        ? (q) => services.ragSearch({ collectionIds: settings.ragCollectionIds, query: q, topK: settings.ragTopK, docIds: state.conv?.docFilter ?? null })
        : null;
    services.registry.docFilter = state.conv?.docFilter?.length ? state.conv.docFilter : null; // feature 027
    // Journal des envois (feature 037) : métadonnées du tour, jamais de contenu
    const lastUser = [...state.conv.messages].reverse().find((m) => m.role === "user");
    const turn = { tools: new Set(), protected: 0, sources: 0, outcome: "ok", wh: null, eur: null, refused: false };
    const track = (ev) => {
      if (ev.type === "tool-start") turn.tools.add(ev.def?.name ?? ev.toolCall?.name);
      else if (ev.type === "protected") turn.protected += ev.count || 0;
      else if (ev.type === "citations") turn.sources = ev.sources?.length ?? 0;
      else if (ev.type === "energy") Object.assign(turn, { wh: ev.report?.wh?.mid ?? null, eur: ev.report?.eur ?? null });
      else if (ev.type === "cost") turn.eur = ev.cost?.eur ?? null;
      else if (ev.type === "assistant-end" && ev.message?.grounding?.noSource) turn.refused = true;
      else if (ev.type === "done" && ev.aborted) turn.outcome = "aborted";
      onEvent(ev);
    };
    const tokensIn = (() => {
      try {
        return conversationTokens(buildView(state.conv.messages, state.conv.summary)) + overheadTokens(settings);
      } catch {
        return null;
      }
    })();
    try {
      await Promise.race([state.toolsReady, sleep(2500)]); // ne pas bloquer si un serveur MCP est lent
      await maybeCompact(provider, model, settings);
      await runAgent({
        provider,
        model,
        messages: state.conv.messages,
        settings,
        registry: services.registry,
        signal: state.abort.signal,
        emit: track,
        requestApproval,
        onAlwaysAllow: async (key) => {
          await patchSettings({ approvedTools: [...new Set([...state.cfg.settings.approvedTools, key])] });
        },
        retrieve,
        summary: state.conv.summary,
        protect: toolProtector(provider),
        strict,
      });
    } catch (e) {
      turn.outcome = "error";
      if (e instanceof LLMError && e.status === 429) showRateLimit(e, provider);
      else showError(describeError(e, provider), retryTurn);
    } finally {
      state.abort = null;
      setBusy(false);
      refreshActions();
      await save();
      if (state.cfg.settings.sendLog) {
        let host = "";
        try {
          host = new URL(provider.baseUrl).host;
        } catch {
          host = "";
        }
        store.appendSendLog(
          {
            at: Date.now(),
            provider: provider.name,
            host,
            model,
            assistant: activeAssistant(state.cfg.settings)?.name ?? "",
            local: isLocalProvider(provider),
            tokensIn: turn.refused ? 0 : tokensIn,
            redacted: (lastUser?.redacted ?? 0) + turn.protected,
            tools: [...turn.tools].filter(Boolean),
            sources: turn.sources,
            outcome: turn.refused ? "refused" : turn.outcome,
            wh: turn.wh,
            eur: turn.eur,
          },
          { retentionDays: state.cfg.settings.retentionDays ?? 0 }
        );
      }
    }
  }

  /** Noms des collections cochées (message de refus du mode « documents uniquement »). */
  async function collectionNames(ids) {
    try {
      const all = await ragdb.listCollections();
      return ids.map((id) => all.find((c) => c.id === id)?.name).filter(Boolean);
    } catch {
      return [];
    }
  }

  // ---- Longues conversations (feature 017) -------------------------------------------------------------

  /** Taille fixe ajoutée à chaque requête : prompt système et description des outils. */
  function overheadTokens(settings) {
    const tools = settings.toolsEnabled ? services.registry.list() : [];
    return estimateTokens(settings.systemPrompt) + estimateTokens(JSON.stringify(tools.map((t) => [t.wireName, t.description, t.inputSchema])));
  }

  /** Résume les anciens échanges si la conversation approche la limite du modèle (même fournisseur). */
  async function maybeCompact(provider, model, settings) {
    const conv = state.conv;
    if (!conv || settings.autoCompact === false) return;
    const window = contextWindow(model, settings);
    const plan = planCompaction(conv.messages, { window, threshold: settings.compactThreshold ?? 0.8, overhead: overheadTokens(settings) });
    if (!plan) return;
    if (plan.cut > (conv.summary?.upTo ?? 0)) {
      setStatus("Conversation longue : résumé des premiers échanges…");
      const prev = conv.summary ?? null;
      const req = summaryRequest(conv.messages, prev?.upTo ?? 0, plan.cut, prev, { window });
      const res = await chat({ provider, model, messages: req.messages, system: req.system, maxTokens: 1500, signal: state.abort?.signal });
      if (res.aborted || !res.content?.trim()) throw new Error("Résumé des anciens échanges interrompu.");
      conv.summary = { text: res.content.trim(), upTo: plan.cut, at: Date.now(), model };
      renderConversation();
      notice(`Conversation longue (≈ ${formatTokens(plan.total)} tokens pour une limite de ${formatTokens(window)}) : les ${plan.cut} premiers messages ont été résumés pour le modèle. Ils restent affichés ici.`);
      await save();
      setStatus("Génération en cours…");
    }
    if (plan.tooBig) notice(`Le dernier message est très long (≈ ${formatTokens(conversationTokens(conv.messages.slice(plan.cut)))} tokens) pour la limite du modèle (${formatTokens(window)}) : la réponse risque d'échouer. Raccourcissez-le ou choisissez un modèle à plus grande fenêtre.`, "warn");
  }

  /** Compteur : taille estimée de ce qui part au modèle / limite du modèle. */
  function updateMeter() {
    const model = getModel();
    if (!state.conv?.messages.length || !model) {
      ui.meter.hidden = true;
      return;
    }
    const settings = effectiveSettings(state.cfg.settings);
    const window = contextWindow(model, settings);
    const used = conversationTokens(buildView(state.conv.messages, state.conv.summary)) + overheadTokens(settings);
    const ratio = used / window;
    ui.meter.hidden = false;
    ui.meter.textContent = `≈ ${formatTokens(used)} / ${formatTokens(window)} tokens${state.conv.summary ? " · résumé actif" : ""}`;
    ui.meter.title = `Taille estimée de la conversation envoyée au modèle (≈ 1 token pour 3,5 caractères) et limite de contexte de « ${model} ». Au-delà de ${Math.round((settings.compactThreshold ?? 0.8) * 100)} %, les anciens échanges sont résumés.`;
    ui.meter.classList.toggle("warn", ratio > (settings.compactThreshold ?? 0.8));
  }

  /** Relance le tour avec le fournisseur / modèle *actuels* (le token a pu être corrigé entre-temps). */
  async function retryTurn() {
    if (state.running || !state.conv) return;
    const provider = currentProvider();
    const model = getModel();
    if (!provider || !model) return notice("Choisissez un fournisseur et un modèle avant de réessayer.", "warn");
    await runTurn(provider, model);
  }

  async function send() {
    const text = ui.input.value.trim();
    if (!text || state.running) return false;
    const provider = currentProvider();
    const model = getModel();
    if (!provider) return notice("Aucun fournisseur IA configuré : ouvrez les paramètres pour en ajouter un.", "warn");
    if (state.cfg.vaultLocked) {
      renderLock();
      ui.lockSlot.querySelector("input")?.focus();
      return notice("Déverrouillez d'abord vos clés API (mot de passe principal).", "warn");
    }
    if (!model) return notice("Choisissez ou saisissez un modèle.", "warn");

    if (!state.conv) {
      state.conv = store.newConversation();
      clear(ui.messages);
    }
    state.conv.providerId = provider.id;
    state.conv.model = model;
    state.conv.assistantId = state.cfg.settings.activeAssistantId ?? null;
    const ctx = state.pageCtx;
    const atts = state.attachments ?? [];
    const composed = composeWithAttachments(composeUserContent(text, ctx), atts);
    const msg = { role: "user", content: composed, ts: Date.now() };
    if (composed !== text) msg.suffix = composed.slice(text.length); // contexte joint, réutilisé si la question est modifiée (025)
    if (!(await guardAndRedact(msg, text, provider))) return false;
    if (atts.length) {
      msg.display ??= text;
      msg.attachments = atts.map((a) => ({ name: a.name, chars: a.chars, sent: a.text.length, truncated: a.truncated }));
      setAttachments([]); // les fichiers accompagnent une seule question (leur texte n'est pas réaffiché)
    }
    if (ctx) {
      msg.display ??= text;
      msg.context = { kind: ctx.kind, title: ctx.title, url: ctx.url, chars: ctx.chars, sent: ctx.text.length, truncated: ctx.truncated };
      setPageContext(null); // le contexte accompagne une seule question
    }
    state.conv.messages.push(msg);
    ui.input.value = ""; // avant l'affichage de la bulle (ses actions dépendent de la conversation)
    if (state.conv.messages.length === 1) state.conv.title = text.replace(/\s+/g, " ").slice(0, 60);
    ui.input.value = "";
    autosize();
    state.stick = true;
    state.rlAuto = 0;
    userBubble(msg);
    await save();
    await runTurn(provider, model);
    return true;
  }

  // ---- Fichiers joints (feature 024) ---------------------------------------------------------------------

  function setAttachments(list) {
    state.attachments = list;
    clear(ui.attachSlot);
    ui.attachSlot.hidden = !list.length;
    for (const a of list)
      ui.attachSlot.append(
        el(
          "div",
          { class: "ctx-chip" },
          el("span", { class: "ctx-label", title: a.note || a.name }, attachmentLabel(a)),
          el("button", { class: "btn small", type: "button", title: "Ajouter ce fichier à la base documentaire (collection de navigation)", onclick: () => addToBase({ name: a.name, text: a.full ?? a.text, url: null, source: "file" }) }, "Ajouter à la base"),
          el("button", { class: "iconbtn", type: "button", title: `Retirer ${a.name}`, "aria-label": `Retirer ${a.name}`, onclick: () => setAttachments(state.attachments.filter((x) => x !== a)) }, icon("x", 14))
        )
      );
  }

  /** Lit les fichiers choisis ou déposés (localement) et les ajoute comme pièces jointes. */
  async function attachFiles(files) {
    const list = [...(state.attachments ?? [])];
    for (const f of files) {
      if (list.length >= ATTACH_MAX_FILES) {
        notice(`${ATTACH_MAX_FILES} fichiers au plus par question : « ${f.name} » n'est pas joint.`, "warn");
        continue;
      }
      if (!isReadable(f.name)) {
        notice(`« ${f.name} » : format non lu (PDF, Word, OpenDocument, PowerPoint, Excel, EPUB, texte, Markdown, CSV, JSON, HTML, code).`, "warn");
        continue;
      }
      setStatus(`Lecture de ${f.name}…`);
      try {
        const { text, note } = await readFileText(f, { onProgress: (i, n) => setStatus(`Lecture de ${f.name} : page ${i}/${n}…`) });
        const used = list.reduce((n, a) => n + a.text.length, 0);
        const a = makeAttachment(f.name, text, used);
        if (!a.text) {
          notice(a.chars ? `« ${f.name} » : plus de place pour joindre du texte à cette question.` : `« ${f.name} » : aucun texte lisible.`, "warn");
          continue;
        }
        list.push({ ...a, note, full: text });
      } catch (e) {
        notice(`« ${f.name} » : ${e.message || e}`, "warn");
      }
    }
    setStatus("");
    setAttachments(list);
    ui.input.focus();
  }

  ui.btnAttach.addEventListener("click", () => ui.attachInput.click());
  ui.attachInput.accept = READABLE_ACCEPT;
  ui.attachInput.addEventListener("change", () => {
    if (ui.attachInput.files?.length) attachFiles([...ui.attachInput.files]);
    ui.attachInput.value = "";
  });
  const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes("Files");
  document.addEventListener("dragover", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    document.body.classList.add("dropping");
  });
  document.addEventListener("dragleave", (e) => {
    if (!e.relatedTarget) document.body.classList.remove("dropping");
  });
  document.addEventListener("drop", (e) => {
    document.body.classList.remove("dropping");
    if (!hasFiles(e)) return;
    e.preventDefault();
    attachFiles([...e.dataTransfer.files]);
  });

  // ---- Masquage des données sensibles (feature 014) ----------------------------------------------------

  const userTerms = () => compileTerms(state.cfg.settings.redactTerms ?? []).matchers;

  /** Masquage automatique des résultats d'outils et extraits (feature 022), ou null si désactivé. */
  function toolProtector(provider) {
    const s = state.cfg.settings;
    if (!s.redactToolResults || (s.redactMode ?? "ask") === "off" || (s.redactExemptLocal !== false && isLocalProvider(provider))) return null;
    const terms = userTerms();
    return (text) => {
      const found = findSensitive(text, { terms });
      if (!found.length) return { text, count: 0 };
      state.conv.redactions ??= {};
      return redact(text, state.conv.redactions, found);
    };
  }

  /** "send" (rien à masquer ou envoi tel quel), "mask" ou "cancel". */
  function redactionDecision(content, provider) {
    const s = state.cfg.settings;
    const mode = s.redactMode ?? "ask";
    if (mode === "off" || (s.redactExemptLocal !== false && isLocalProvider(provider))) return Promise.resolve("send");
    const found = findSensitive(content, { terms: userTerms() });
    if (!found.length) return Promise.resolve("send");
    if (mode === "auto") {
      notice(`Masqué avant l'envoi : ${summarizeFindings(found)}.`);
      return Promise.resolve("mask");
    }
    return new Promise((resolve) => {
      const done = (d) => {
        clear(ui.redactSlot);
        ui.redactSlot.hidden = true;
        resolve(d);
        ui.input.focus();
      };
      const maskBtn = el("button", { class: "btn small primary", type: "button", onclick: () => done("mask") }, "Masquer et envoyer");
      clear(ui.redactSlot).append(
        el(
          "div",
          { class: "redact-box", role: "alertdialog", "aria-labelledby": "redact-title", "aria-describedby": "redact-desc" },
          el("strong", { id: "redact-title" }, "Données sensibles détectées"),
          el("p", { id: "redact-desc" }, `${summarizeFindings(found)}. Masquées, elles seront remplacées par des marqueurs (ex. [E-MAIL 1]) dans ce qui part vers « ${provider.name || "le fournisseur"} » ; vous verrez toujours les vraies valeurs ici.`),
          el(
            "div",
            { class: "row" },
            maskBtn,
            el("button", { class: "btn small", type: "button", onclick: () => done("send") }, "Envoyer tel quel"),
            el("button", { class: "btn small", type: "button", onclick: () => done("cancel") }, "Annuler")
          )
        )
      );
      ui.redactSlot.hidden = false;
      maskBtn.focus();
    });
  }

  /** Réaffiche les valeurs d'origine à la place des marqueurs connus de la conversation (réponses du modèle). */
  function unmaskIn(root) {
    const map = state.conv?.redactions;
    if (!map || !Object.keys(map).length) return;
    const NF = document.defaultView?.NodeFilter ?? { SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2 };
    const walker = document.createTreeWalker(root, NF.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) if (/\[[A-ZÉ-]+ \d+\]/.test(walker.currentNode.nodeValue)) nodes.push(walker.currentNode);
    for (const n of nodes) {
      const parts = restoreMarkers(n.nodeValue, map);
      if (parts.length === 1 && typeof parts[0] === "string") continue;
      n.replaceWith(...parts.map((p) => (typeof p === "string" ? p : el("mark", { class: "unmasked", title: `Masqué à l'envoi (${p.marker})` }, p.value))));
    }
  }

  // ---- Contexte de page et menu contextuel (feature 011) ------------------------------------------------

  function setPageContext(ctx, page = null) {
    state.pageCtx = ctx;
    state.pageRaw = ctx ? page : null;
    clear(ui.contextSlot);
    ui.contextSlot.hidden = !ctx;
    if (!ctx) return;
    const remove = el("button", { class: "iconbtn", type: "button", title: "Retirer le contexte", "aria-label": "Retirer le contexte", onclick: () => setPageContext(null) }, icon("x", 14));
    const addBtn = el("button", { class: "btn small", type: "button", title: "Ajouter ce texte à la base documentaire (collection de navigation)", onclick: () => capture(ctx.kind === "selection" ? "capture-selection" : "capture-page", page) }, "Ajouter à la base");
    ui.contextSlot.append(
      el("div", { class: "ctx-chip", title: ctx.url ?? ctx.title }, el("span", { class: `ctx-label${ctx.truncated ? " truncated" : ""}` }, contextLabel(ctx)), addBtn, remove)
    );
  }

  const UNREADABLE =
    "Impossible de lire cette page : les pages internes de Firefox (about:, réglages), le lecteur PDF intégré, la boutique d'extensions et certains sites protégés ne sont pas accessibles aux extensions. Copiez le texte dans la zone de saisie ou enregistrez le document pour l'importer dans la base documentaire.";

  /** Lit la page de l'onglet actif (barre latérale ou popup). */
  async function readActivePage() {
    const [tab] = await ext().tabs.query({ active: true, currentWindow: true });
    if (!tab) throw new Error("aucun onglet actif");
    const [res] = await ext().scripting.executeScript({ target: { tabId: tab.id }, files: [EXTRACT_SCRIPT] });
    if (!res?.result) throw new Error("page illisible");
    return res.result;
  }

  // Bouton « Page » : la barre latérale n'a pas activeTab, il faut l'accès aux sites (demandé depuis le clic).
  // En popup, l'ouverture par le bouton de la barre d'outils accorde activeTab : rien à demander.
  ui.btnPage.hidden = mode === "tab";
  ui.btnPage.addEventListener("click", () => {
    if (state.pageCtx) return setPageContext(null);
    attachPage("selection");
  });

  /** Joint la page ou la sélection. À appeler DIRECTEMENT depuis un geste de l'utilisateur (autorisation). */
  function attachPage(prefer) {
    if (mode === "tab") return notice("En onglet, le chat ne peut pas lire une autre page : utilisez la barre latérale ou le clic droit.", "warn");
    const perm =
      mode === "popup" || !ext()?.permissions?.request
        ? Promise.resolve(true)
        : Promise.resolve(ext().permissions.request({ origins: ["<all_urls>"] })).catch(() => false);
    perm.then(async (ok) => {
      if (ok === false) return notice("Accès aux pages refusé : le bouton « Page » ne peut pas lire l'onglet. Le menu du clic droit (« Discuter de cette page ») fonctionne sans cette autorisation.", "warn");
      let page;
      try {
        page = await readActivePage();
      } catch {
        return notice(UNREADABLE, "warn");
      }
      const ctx = makeContext(page, { prefer });
      if (!ctx) return notice("Cette page ne contient pas de texte lisible.", "warn");
      setPageContext(ctx, page);
      ui.input.focus();
    });
  }

  /** Ajoute la page ou la sélection à la collection de navigation (créée au besoin). */
  async function capture(action, page) {
    const ctx = makeContext(page, { prefer: action === "capture-page" ? "page" : "selection", limit: CAPTURE_CHAR_LIMIT });
    if (!ctx) return notice(page?.unreadable ? UNREADABLE : "Rien à ajouter : aucun texte lisible.", "warn");
    return addToBase({ name: captureName(ctx), text: ctx.text, url: ctx.url, source: ctx.kind, truncated: ctx.truncated });
  }

  /** Ajoute un texte (page, sélection, fichier joint) à la collection de navigation, créée au besoin. */
  async function addToBase(doc) {
    const ctx = { kind: doc.source, url: doc.url, text: String(doc.text ?? "").slice(0, CAPTURE_CHAR_LIMIT), truncated: !!doc.truncated || String(doc.text ?? "").length > CAPTURE_CHAR_LIMIT, title: doc.name };
    const s = state.cfg.settings;
    let col = s.ragCaptureCollectionId ? await ragdb.getCollection(s.ragCaptureCollectionId).catch(() => null) : null;
    let created = false;
    if (!col) {
      col = (await ragdb.listCollections()).find((c) => c.name === "Navigation");
      if (!col) {
        col = await ragdb.createCollection("Navigation", s.embedding?.providerId && s.embedding?.model ? { ...s.embedding } : null);
        created = true;
      }
      const active = s.ragCollectionIds.includes(col.id) ? s.ragCollectionIds : [...s.ragCollectionIds, col.id];
      await patchSettings({ ragCaptureCollectionId: col.id, ragCollectionIds: active });
    }
    const n = notice(`Ajout de « ${doc.name} » à la base documentaire…`);
    try {
      const embedFn = col.embedding ? await services.getEmbedder(col.embedding) : null;
      if (col.embedding && !embedFn) throw new Error("le fournisseur d'embeddings de cette collection est introuvable.");
      const before = ctx.kind === "page" && ctx.url ? (await ragdb.listDocuments(col.id)).some((d) => d.url === ctx.url && d.source === "page") : false;
      await ragdb.addDocument(
        col.id,
        { name: doc.name, text: ctx.text, url: ctx.url, source: ctx.kind },
        {
          chunkSize: s.ragChunkSize,
          overlap: s.ragChunkOverlap,
          embedder: embedFn ? (t) => embedFn(t) : null,
          replaceUrl: ctx.kind === "page",
        }
      );
      n.className = "notice ok";
      n.textContent =
        `Ajouté à « ${col.name} »${created ? " (collection créée et activée pour vos questions)" : ""} : ${doc.name}` +
        (before ? " — version précédente remplacée" : "") +
        (ctx.truncated ? " — texte tronqué" : "") +
        ".";
    } catch (e) {
      n.className = "notice warn";
      n.textContent = `Ajout impossible : ${e.message || e}`;
    }
  }

  /** Action venue du menu contextuel (déposée par background.js dans storage.session). */
  async function handlePending(p) {
    const spec = ACTIONS[p?.action];
    if (!spec) return;
    if (spec.capture) return capture(p.action, p);
    const ctx = makeContext(p, { prefer: spec.needs });
    if (!ctx) return notice(p.unreadable ? UNREADABLE : spec.needs === "selection" ? "Aucun texte sélectionné." : "Cette page ne contient pas de texte lisible.", "warn");
    setPageContext(ctx, p);
    if (!spec.prompt) return ui.input.focus();
    if (state.running) {
      ui.input.value = spec.prompt;
      autosize();
      return notice("Une réponse est en cours : la demande est prête, envoyez-la quand vous voulez.", "warn");
    }
    ui.input.value = spec.prompt;
    if (!(await send())) {
      // fournisseur / modèle manquant : la demande reste dans la zone de saisie
    }
  }

  let myWindowId = null;
  async function consumePending() {
    if (!ext()?.storage?.session || mode === "popup" || (mode === "tab" && ext().sidebarAction)) return;
    const { pendingAction: p } = await ext().storage.session.get("pendingAction");
    if (!p || state.lastPendingId === p.id || Date.now() - p.ts > 120000) return;
    if (p.windowId != null && myWindowId != null && p.windowId !== myWindowId) return;
    state.lastPendingId = p.id;
    await ext().storage.session.remove("pendingAction");
    await handlePending(p);
  }

  async function regenerate() {
    if (state.running || !state.conv) return;
    const msgs = state.conv.messages;
    let idx = -1;
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].role === "user") {
        idx = i;
        break;
      }
    }
    if (idx < 0) return;
    msgs.length = idx + 1;
    renderConversation();
    await save();
    const provider = currentProvider();
    const model = getModel();
    if (provider && model) await runTurn(provider, model);
  }

  async function newChat() {
    if (state.running) return setStatus("Arrêtez d'abord la génération en cours.");
    state.conv = null;
    state.toolViews.clear();
    await store.setLastConversationId(null);
    renderDocFilter();
    renderWelcome();
    renderSelectors();
    closePanel();
    ui.input.focus();
  }

  /** Dernière conversation ouverte, ou null (absente, illisible ou coffre verrouillé). */
  async function loadLastConversation() {
    const id = await store.getLastConversationId();
    return id ? store.loadConversation(id).catch(() => null) : null;
  }

  const LOCKED_HISTORY = "🔒 Conversations verrouillées : déverrouillez avec votre mot de passe principal (en haut de la barre latérale) pour les lire et les rechercher.";

  async function openConversation(id) {
    if (state.running) return setStatus("Arrêtez d'abord la génération en cours.");
    let c;
    try {
      c = await store.loadConversation(id);
    } catch {
      return notice(LOCKED_HISTORY, "warn");
    }
    if (!c) return notice("Conversation illisible (chiffrée avec une clé qui n'existe plus).", "warn");
    state.conv = c;
    await store.setLastConversationId(c.id);
    // La conversation retient son assistant (feature 016)
    if (c.assistantId !== undefined && c.assistantId !== state.cfg.settings.activeAssistantId && (c.assistantId === null || (state.cfg.settings.assistants ?? []).some((a) => a.id === c.assistantId))) {
      await patchSettings({ activeAssistantId: c.assistantId });
      renderAssistants();
      updateWebBtn();
      refreshTools(true);
    }
    renderConversation();
    renderDocFilter();
    renderSelectors();
    closePanel();
  }

  // ---- Panneaux ---------------------------------------------------------------------------------------

  function positionPanel() {
    ui.panel.style.setProperty("--top-h", `${ui.top.offsetHeight}px`);
  }
  // Panneaux : focus placé dans le panneau à l'ouverture, rendu au bouton d'origine à la fermeture (feature 021)
  let panelOpener = null;
  function closePanel() {
    const hadFocus = ui.panel.contains(document.activeElement);
    state.panel = null;
    ui.panel.hidden = true;
    clear(ui.panel);
    if ((hadFocus || document.activeElement === document.body) && panelOpener?.isConnected) panelOpener.focus();
    panelOpener = null;
  }
  function openPanel(kind) {
    if (state.panel === kind) return closePanel();
    if (!state.panel) panelOpener = document.activeElement !== document.body ? document.activeElement : null;
    state.panel = kind;
    ui.panel.hidden = false;
    ui.panel.setAttribute("aria-label", kind === "history" ? "Historique" : kind === "document" ? "Document cité" : "Outils et connaissances");
    positionPanel();
    renderPanel(true);
  }
  async function renderPanel(focus = false) {
    const kind = state.panel;
    const frag = document.createDocumentFragment();
    if (kind === "history") await buildHistory(frag);
    else if (kind === "tools") await buildTools(frag);
    else if (kind === "document") await buildDocument(frag);
    if (state.panel !== kind) return;
    clear(ui.panel).append(frag);
    if (focus) ui.panel.querySelector("input, select, textarea, button:not(.panel-head button)")?.focus();
    if (kind === "document") ui.panel.querySelector(".doc-chunk.cited")?.scrollIntoView?.({ block: "center" });
  }

  // ---- Source précise et limitation aux documents choisis (feature 027) --------------------------------

  /** Texte avec les mots de la recherche surlignés (éléments <mark>, jamais de HTML). */
  const markParts = (text, query) => highlightParts(text, query).map((p) => (typeof p === "string" ? p : el("mark", { class: "hl" }, p.mark)));

  function openDocument(src) {
    state.docSource = src;
    if (state.panel === "document") return renderPanel(true);
    openPanel("document");
  }

  async function buildDocument(frag) {
    const src = state.docSource;
    let data = null;
    try {
      data = src?.docId ? await ragdb.documentChunks(src.docId) : null;
    } catch {
      frag.append(panelHead(src?.docName ?? "Document"));
      return frag.append(el("p", { class: "muted" }, "🔒 Base documentaire verrouillée : déverrouillez avec votre mot de passe principal pour afficher la source."));
    }
    frag.append(panelHead(data ? data.doc.name : "Document"));
    if (!data) return frag.append(el("p", { class: "muted" }, "Ce document n'est plus dans la base documentaire (supprimé ou collection réindexée)."));
    const chunks = mergeChunks(data.chunks);
    const body = el("div", { class: "doc-view" });
    let cited = null;
    for (const c of chunks) {
      const isCited = c.idx === src.idx;
      const node = el("div", { class: `doc-chunk${isCited ? " cited" : ""}`, "data-idx": String(c.idx), tabindex: isCited ? "-1" : null }, ...(isCited ? markParts(c.text, src.query) : [c.text]));
      if (isCited) cited = node;
      body.append(node);
    }
    // Passages précédent / suivant contenant les mots de la recherche
    const hits = [...body.children].filter((n) => highlightParts(n.textContent, src.query).some((p) => typeof p !== "string"));
    const go = (dir) => {
      const cur = body.querySelector(".doc-chunk.cited") ?? cited;
      const i = hits.indexOf(cur);
      const next = hits[i + dir] ?? (i < 0 ? hits[0] : null);
      if (!next || next === cur) return;
      cur?.classList.remove("cited");
      cur?.replaceChildren(cur.textContent);
      next.classList.add("cited");
      next.replaceChildren(...markParts(next.textContent, src.query));
      next.setAttribute("tabindex", "-1");
      next.scrollIntoView?.({ block: "center" });
      next.focus();
    };
    frag.append(
      el("p", { class: "hint" }, `Passage cité [${src.n}]${data.doc.url ? ` — source : ${data.doc.url}` : ""}. Mots de la recherche surlignés.`),
      el(
        "div",
        { class: "row" },
        el("button", { class: "btn small", type: "button", disabled: hits.length < 2, onclick: () => go(-1) }, "‹ Passage précédent"),
        el("button", { class: "btn small", type: "button", disabled: hits.length < 2, onclick: () => go(1) }, "Passage suivant ›")
      ),
      body
    );
  }

  function setDocFilter(ids) {
    if (!state.conv) state.conv = store.newConversation();
    state.conv.docFilter = ids.length ? ids : undefined;
    renderDocFilter();
    if (state.conv.messages.length) save();
  }

  function renderDocFilter() {
    const ids = state.conv?.docFilter ?? [];
    clear(ui.docFilterSlot);
    ui.docFilterSlot.hidden = !ids.length;
    if (!ids.length) return;
    ui.docFilterSlot.append(
      el(
        "div",
        { class: "ctx-chip" },
        el("span", { class: "ctx-label", title: "La recherche documentaire de cette conversation est limitée aux documents choisis (panneau Outils)." }, `📚 ${ids.length} document(s) seulement`),
        el("button", { class: "iconbtn", type: "button", title: "Retirer la limite", "aria-label": "Retirer la limite aux documents choisis", onclick: () => setDocFilter([]) }, icon("x", 14))
      )
    );
  }

  /** Liste des documents d'une collection, à cocher pour limiter la conversation (panneau Outils). */
  function docFilterPicker(c) {
    const box = el("details", { class: "doc-filter" }, el("summary", {}, "Limiter cette conversation à certains documents…"));
    box.addEventListener(
      "toggle",
      async () => {
        if (!box.open || box.dataset.loaded) return;
        let docs;
        try {
          docs = await ragdb.listDocuments(c.id);
        } catch {
          return box.append(el("p", { class: "muted" }, "🔒 Base documentaire verrouillée : déverrouillez avec votre mot de passe principal."));
        }
        box.dataset.loaded = "1";
        for (const d of docs)
          box.append(
            checkbox(d.name, (state.conv?.docFilter ?? []).includes(d.id), (on) => {
              const set = new Set(state.conv?.docFilter ?? []);
              if (on) set.add(d.id);
              else set.delete(d.id);
              setDocFilter([...set]);
            })
          );
        if (!docs.length) box.append(el("p", { class: "muted" }, "Aucun document."));
      },
      { once: false }
    );
    return box;
  }

  const panelHead = (title, ...extra) =>
    el("div", { class: "panel-head" }, el("h2", {}, title), ...extra, el("button", { class: "iconbtn", type: "button", title: "Fermer", onclick: closePanel }, icon("x")));

  async function buildHistory(frag) {
    const index = await store.listConversations();
    // Contenu complet chargé une fois à l'ouverture du panneau, pour la recherche plein texte (feature 015)
    let full = null;
    const locked = index.some((c) => c.locked);
    const loadAll = async () => {
      if (locked) return []; // contenu chiffré illisible sans le mot de passe principal (feature 031)
      return (full ??= (await Promise.all(index.map((c) => store.loadConversation(c.id).catch(() => null)))).filter(Boolean));
    };
    const search = el("input", { type: "search", placeholder: "Rechercher dans les conversations…", "aria-label": "Rechercher dans les conversations (titres et messages)" });
    const count = el("p", { class: "sr", role: "status" });
    const list = el("div", { class: "conv-list" });
    let confirmAll = false;
    const clearBtn = el("button", { class: "btn danger small", type: "button" }, "Tout supprimer");
    const exportAllBtn = el(
      "button",
      {
        class: "btn small",
        type: "button",
        title: "Télécharger toutes les conversations dans un fichier JSON",
        onclick: async () => {
          download(document, `ai-chat-conversations-${new Date().toISOString().slice(0, 10)}.json`, exportAll(await loadAll()), "application/json");
        },
      },
      icon("download", 14),
      " Exporter tout (JSON)"
    );
    // Export .odt / .docx d'une conversation (feature 032) : contenu chargé à l'ouverture du panneau
    const convExportMenu = (c) =>
      exportMenu(
        () => {
          const conv = (full ?? []).find((x) => x.id === c.id) ?? { ...c, messages: [] };
          return { title: conv.title || "Conversation", blocks: conversationBlocks(conv), name: conv };
        },
        `« ${c.title || "Sans titre"} »`
      );
    const exportOne = async (id) => {
      const c = await store.loadConversation(id);
      if (c) download(document, fileName(c, "md"), toMarkdown(c), "text/markdown");
    };
    loadAll(); // pour les exports en document (lecture locale)
    let seq = 0;
    const paint = async () => {
      const q = search.value.trim();
      const my = ++seq;
      const shown = q ? searchConversations(await loadAll(), q) : index.map((c) => ({ ...c, snippet: "" }));
      if (my !== seq) return; // frappe plus récente
      clear(list);
      count.textContent = q ? `${shown.length} conversation(s) trouvée(s)` : "";
      if (!shown.length) list.append(el("p", { class: "muted" }, index.length ? "Aucun résultat." : "Aucune conversation enregistrée."));
      for (const c of shown) {
        list.append(
          el(
            "div",
            { class: `conv${state.conv?.id === c.id ? " current" : ""}` },
            el(
              "button",
              { class: "conv-open", type: "button", onclick: () => openConversation(c.id) },
              el("span", { class: "conv-title" }, c.title || "Sans titre"),
              c.snippet ? el("span", { class: "conv-snippet" }, c.snippet) : null,
              el("span", { class: "conv-date" }, new Date(c.updatedAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }))
            ),
            el("button", { class: "iconbtn", type: "button", title: "Exporter en Markdown", "aria-label": `Exporter « ${c.title || "Sans titre"} » en Markdown`, onclick: () => exportOne(c.id) }, icon("download", 14)),
            convExportMenu(c),
            el(
              "button",
              {
                class: "iconbtn",
                type: "button",
                title: "Supprimer",
                "aria-label": `Supprimer « ${c.title || "Sans titre"} »`,
                onclick: async () => {
                  await store.deleteConversation(c.id);
                  index.splice(index.findIndex((x) => x.id === c.id), 1);
                  if (full) full = full.filter((x) => x.id !== c.id);
                  if (state.conv?.id === c.id && !state.running) await newChat(), openPanel("history");
                  else paint();
                },
              },
              icon("trash", 14)
            )
          )
        );
      }
      clearBtn.hidden = exportAllBtn.hidden = !index.length;
    };
    clearBtn.addEventListener("click", async () => {
      if (!confirmAll) {
        confirmAll = true;
        clearBtn.textContent = "Confirmer la suppression de tout ?";
        return;
      }
      await store.deleteAllConversations();
      index.length = 0;
      full = [];
      confirmAll = false;
      clearBtn.textContent = "Tout supprimer";
      if (!state.running) await newChat(), openPanel("history");
      else paint();
    });
    let timer = 0;
    search.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(paint, 150);
    });
    await paint();
    frag.append(panelHead("Historique"), ...(locked ? [el("p", { class: "notice warn", role: "status" }, LOCKED_HISTORY)] : []), search, count, list, el("div", { class: "section row" }, exportAllBtn, clearBtn));
    if (locked) for (const n of [search, exportAllBtn]) n.disabled = true;
  }

  const checkbox = (label, checked, onChange, hint) =>
    el(
      "label",
      { class: "check" },
      el("input", { type: "checkbox", checked: !!checked, onchange: (e) => onChange(e.target.checked) }),
      el("span", {}, label, hint ? el("div", { class: "hint" }, hint) : null)
    );

  function enabledToolCount() {
    const s = state.cfg.settings;
    if (!s.toolsEnabled) return 0;
    const disabled = new Set(s.disabledTools);
    return services.registry.list().filter((t) => !disabled.has(t.approvalKey)).length;
  }
  function updateBadge() {
    const n = enabledToolCount();
    if (n) ui.btnTools.dataset.count = String(n);
    else delete ui.btnTools.dataset.count;
  }

  // ---- Titre de l'application -------------------------------------------------------------------------
  // Dans la barre latérale, Firefox affiche déjà le titre (sidebarAction.setTitle, voir background.js) : le titre de la
  // page n'est visible qu'en popup et en onglet.
  const viewMode = new URLSearchParams(globalThis.location?.search ?? "").get("mode") || "sidebar";
  function applyTitle() {
    const t = String(state.cfg.settings.appTitle || "").trim() || "AI Chat";
    document.title = t;
    ui.appTitle.textContent = t;
    ui.appTitle.hidden = viewMode === "sidebar";
  }

  // ---- Clés API verrouillées (mot de passe principal) ---------------------------------------------------
  function renderLock() {
    clear(ui.lockSlot);
    if (!state.cfg.vaultLocked) return;
    const pwd = el("input", { type: "password", placeholder: "Mot de passe principal", autocomplete: "current-password", "aria-label": "Mot de passe principal" });
    const status = el("span", { class: "hint" });
    const go = async () => {
      if (!pwd.value) return;
      status.textContent = "Vérification…";
      if (await store.unlockVault(pwd.value)) {
        await store.migrateSecrets().catch(() => {}); // données au repos d'une version antérieure (feature 031)
        state.cfg = await store.loadConfig();
        renderLock();
        if (!state.conv && !state.running) {
          // Dernière conversation, illisible tant que le coffre était verrouillé
          const last = await loadLastConversation();
          if (last) {
            state.conv = last;
            renderConversation();
          }
        }
        renderSelectors();
        scheduleRefresh();
        setStatus("Clés API déverrouillées.");
      } else {
        status.textContent = "Mot de passe incorrect.";
        pwd.select();
      }
    };
    pwd.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        go();
      }
    });
    ui.lockSlot.append(
      el(
        "div",
        { class: "notice warn lock", role: "alert" },
        el("div", {}, "🔒 Clés API verrouillées : saisissez votre mot de passe principal (il protège aussi vos conversations et votre base documentaire)."),
        el("div", { class: "lock-row" }, pwd, el("button", { class: "btn small primary", type: "button", onclick: go }, "Déverrouiller")),
        status
      )
    );
  }

  function updateWebBtn() {
    const on = !!effectiveSettings(state.cfg.settings).webSearchEnabled;
    ui.btnWeb.setAttribute("aria-pressed", String(on));
    ui.btnWeb.title = on ? "Recherche web activée (cliquer pour désactiver)" : "Recherche web désactivée (cliquer pour activer)";
  }

  function refreshTools(force = false) {
    state.toolsReady = services.registry
      .refresh({ force })
      .then(() => {
        updateBadge();
        if (state.panel === "tools") renderPanel();
      })
      .catch((e) => console.warn("Outils :", e));
    return state.toolsReady;
  }
  let refreshTimer = 0;
  const scheduleRefresh = () => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => refreshTools(), 300);
  };

  const plural = (n, w) => `${n} ${w}${n > 1 ? "s" : ""}`;
  function serverCounts(st) {
    return [plural(st.toolCount, "outil"), st.resourceCount ? plural(st.resourceCount, "ressource") : "", st.promptCount ? plural(st.promptCount, "prompt") : ""].filter(Boolean).join(" · ");
  }

  /** Prompts MCP : un clic (et ses arguments éventuels) remplit la zone de saisie ; rien n'est envoyé. */
  function promptsView(prompts) {
    const wrap = el("div", { class: "prompts" }, el("div", { class: "prompts-head" }, "Prompts proposés par le serveur"));
    for (const p of prompts) {
      const row = el("div", { class: "prompt" });
      const fill = async (args) => {
        const btn = row.querySelector("button");
        if (btn) btn.disabled = true;
        try {
          const t = await services.registry.getPrompt(p.serverId, p.name, args);
          if (!t) return notice(`Le prompt « ${p.title} » est vide.`, "warn");
          ui.input.value = t;
          autosize();
          closePanel();
          ui.input.focus();
          setStatus(`Prompt « ${p.title} » inséré : relisez-le puis envoyez.`);
        } catch (e) {
          notice(`Prompt « ${p.title} » : ${e.message || e}`, "warn");
        } finally {
          if (btn) btn.disabled = false;
        }
      };
      const head = el(
        "button",
        {
          class: "btn small prompt-btn",
          type: "button",
          title: p.description || p.title,
          onclick: () => {
            if (!p.arguments.length) return fill({});
            const open = row.querySelector("form");
            if (open) return open.remove();
            const inputs = p.arguments.map((a) => el("input", { type: "text", name: a.name, required: a.required, placeholder: a.description || a.title, "aria-label": a.title }));
            const form = el(
              "form",
              {
                class: "prompt-form",
                onsubmit: (e) => {
                  e.preventDefault();
                  fill(Object.fromEntries(inputs.map((i) => [i.name, i.value.trim()]).filter(([, v]) => v !== "")));
                },
              },
              ...p.arguments.map((a, i) => el("label", {}, el("span", {}, a.title + (a.required ? " *" : "")), inputs[i])),
              el("button", { class: "btn small primary", type: "submit" }, "Insérer dans la saisie")
            );
            row.append(form);
            inputs[0]?.focus();
          },
        },
        p.title
      );
      row.append(head);
      if (p.description) row.append(el("div", { class: "hint" }, p.description.slice(0, 160)));
      wrap.append(row);
    }
    return wrap;
  }

  async function buildTools(frag) {
    const s = state.cfg.settings;
    const reg = services.registry;
    const collections = await ragdb.listCollections();

    const refreshBtn = el("button", { class: "iconbtn", type: "button", title: "Reconnecter les serveurs et recharger les outils", onclick: () => refreshTools(true) }, icon("refresh"));
    frag.append(panelHead("Outils et connaissances", refreshBtn));

    frag.append(
      el(
        "div",
        { class: "section" },
        checkbox("Activer les outils", s.toolsEnabled, async (v) => (await patchSettings({ toolsEnabled: v }), updateBadge())),
        checkbox("Demander confirmation avant chaque exécution", s.confirmTools, (v) => patchSettings({ confirmTools: v }), "Recommandé : un outil peut agir sur vos données, et son résultat peut contenir des instructions malveillantes.")
      )
    );

    // Serveurs MCP et RAG distants
    const sec = el("div", { class: "section" }, el("h3", {}, "Serveurs MCP et RAG distants"));
    const statuses = reg.getStatus().filter((x) => x.type !== "rag");
    if (!statuses.length) sec.append(el("p", { class: "muted" }, "Aucun serveur actif. Ajoutez-en dans les paramètres."));
    const disabled = new Set(s.disabledTools);
    for (const st of statuses) {
      const box = el(
        "div",
        { class: "src" },
        el("div", { class: "src-head" }, el("span", { class: "grow", title: st.name }, st.name), el("span", { class: `badge ${st.ok ? "ok" : "error"}` }, st.ok ? serverCounts(st) : "erreur"))
      );
      if (!st.ok) box.append(el("div", { class: "err" }, st.error));
      const prompts = reg.prompts?.().filter((p) => p.serverId === st.id) ?? [];
      if (prompts.length) box.append(promptsView(prompts));
      for (const t of reg.list().filter((d) => d.sourceId === st.id)) {
        box.append(checkbox(t.name, !disabled.has(t.approvalKey), async (on) => {
          const set = new Set(state.cfg.settings.disabledTools);
          if (on) set.delete(t.approvalKey);
          else set.add(t.approvalKey);
          await patchSettings({ disabledTools: [...set] });
          updateBadge();
        }, t.description ? t.description.slice(0, 140) : ""));
      }
      sec.append(box);
    }
    frag.append(sec);

    // RAG local
    const rag = el("div", { class: "section" }, el("h3", {}, "Bases de connaissances locales"));
    if (!collections.length) rag.append(el("p", { class: "muted" }, "Aucune base. Créez-en une dans Paramètres > RAG."));
    for (const c of collections) {
      rag.append(
        checkbox(`${c.name} — ${c.docCount} doc., ${c.chunkCount} extraits${c.embedding ? " (embeddings)" : ""}`, s.ragCollectionIds.includes(c.id), async (on) => {
          const set = new Set(state.cfg.settings.ragCollectionIds);
          if (on) set.add(c.id);
          else set.delete(c.id);
          await patchSettings({ ragCollectionIds: [...set] });
          refreshTools();
        })
      );
      if (s.ragCollectionIds.includes(c.id) && c.docCount) rag.append(docFilterPicker(c));
    }
    if (collections.length) {
      rag.append(
        el("p", { class: "hint" }, "Les collections cochées sont proposées au modèle via l'outil « rag_search »."),
        checkbox("Injecter automatiquement les extraits pertinents", s.ragAutoInject, (v) => patchSettings({ ragAutoInject: v }), "La question est recherchée avant l'envoi, sans appel d'outil."),
        checkbox(
          "Répondre uniquement à partir des documents",
          !!s.ragStrict,
          (v) => patchSettings({ ragStrict: v }),
          "Sans extrait pertinent, aucune question n'est envoyée au modèle ; les phrases sans source [n] sont signalées sous la réponse. Recherche web et outils MCP non proposés."
        )
      );
    }
    frag.append(rag);

    const approved = s.approvedTools.length;
    frag.append(
      el(
        "div",
        { class: "section" },
        el("h3", {}, "Autorisations mémorisées"),
        el("p", { class: "muted" }, approved ? `${approved} outil(s) autorisé(s) en permanence.` : "Aucune."),
        approved
          ? el("button", { class: "btn small", type: "button", onclick: async () => (await patchSettings({ approvedTools: [] }), renderPanel()) }, "Tout réinitialiser")
          : null,
        el("div", { class: "section" }, el("button", { class: "btn small", type: "button", onclick: openOptions }, "Ouvrir les paramètres"))
      )
    );
  }

  // ---- Saisie -----------------------------------------------------------------------------------------

  function autosize() {
    ui.input.style.height = "auto";
    ui.input.style.height = `${Math.min(ui.input.scrollHeight, Math.round((globalThis.innerHeight || 600) * 0.4))}px`;
  }
  // ---- Commandes « / » : prompts personnels (feature 016) ----------------------------------------------
  const slash = { items: [], active: 0 };
  function closeSlash() {
    slash.items = [];
    ui.slashMenu.hidden = true;
    clear(ui.slashMenu);
    ui.input.removeAttribute("aria-activedescendant");
  }
  function paintSlash() {
    clear(ui.slashMenu);
    slash.items.forEach((p, i) => {
      const li = el(
        "li",
        { id: `slash-${i}`, role: "option", "aria-selected": String(i === slash.active), class: i === slash.active ? "active" : "" },
        el("span", { class: "slash-name" }, `/${p.name}`),
        el("span", { class: "slash-title" }, p.title || "")
      );
      // mousedown : garde le focus dans la saisie ; le choix reste un geste de l'utilisateur (autorisation « Page »)
      li.addEventListener("mousedown", (e) => e.preventDefault());
      li.addEventListener("click", () => chooseSlash(i));
      ui.slashMenu.append(li);
    });
    ui.slashMenu.hidden = !slash.items.length;
    if (slash.items.length) ui.input.setAttribute("aria-activedescendant", `slash-${slash.active}`);
    else ui.input.removeAttribute("aria-activedescendant");
  }
  function updateSlash() {
    slash.items = matchPrompts(state.cfg.settings.userPrompts, ui.input.value);
    slash.active = Math.min(slash.active, Math.max(0, slash.items.length - 1));
    if (!slash.items.length) return closeSlash();
    paintSlash();
  }
  /** Insère le prompt choisi (variables remplacées) ; rien n'est envoyé. */
  function chooseSlash(i, rest = "") {
    const p = slash.items[i];
    closeSlash();
    if (!p) return;
    applyPrompt(p, rest);
  }
  function applyPrompt(p, rest) {
    const vars = promptVariables(p.text);
    const insert = (values) => {
      const { text } = expandPrompt({ ...p, text: fillPrompt(p.text, values) }, { rest });
      ui.input.value = text;
      autosize();
      ui.input.focus();
      setStatus(`Prompt « ${p.title || p.name} » inséré : relisez-le puis envoyez.`);
    };
    const { attach } = expandPrompt(p, { rest });
    if (attach && !state.pageCtx) attachPage(attach); // dans le même geste (clic ou touche) que le choix
    if (!vars.length) return insert({});
    promptForm(p, vars, insert); // feature 038
  }

  /** Formulaire des variables d'un prompt, au-dessus de la saisie ; rien n'est envoyé. */
  function promptForm(p, vars, done) {
    ui.promptSlot?.remove();
    const fields = vars.map((v, i) => {
      const id = `pv-${i}`;
      const input =
        v.kind === "select"
          ? el("select", { id }, ...v.options.map((o) => el("option", { value: o, text: o })))
          : v.kind === "textarea"
            ? el("textarea", { id, rows: 3 })
            : el("input", { id, type: "text", autocomplete: "off" });
      input.value = v.default ?? "";
      return { v, input, row: el("div", { class: "pv-row" }, el("label", { for: id }, v.name), input) };
    });
    const close = () => {
      form.remove();
      ui.promptSlot = null;
      ui.input.focus();
    };
    const form = el(
      "form",
      { class: "prompt-form card", "aria-label": `Variables du prompt « ${p.title || p.name} »` },
      el("strong", {}, `/${p.name} — ${p.title || "prompt"}`),
      ...fields.map((f) => f.row),
      el("div", { class: "row" }, el("button", { class: "btn primary small", type: "submit" }, "Insérer"), el("button", { class: "btn small", type: "button", onclick: close }, "Annuler"))
    );
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const values = Object.fromEntries(fields.map((f) => [f.v.name, f.input.value]));
      form.remove();
      ui.promptSlot = null;
      done(values);
    });
    form.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
      } else if (e.key === "Enter" && e.target.tagName === "TEXTAREA" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        form.requestSubmit();
      }
    });
    ui.form.before(form);
    ui.promptSlot = form;
    fields[0].input.focus();
    setStatus(`Complétez les ${vars.length} champ(s) du prompt « ${p.title || p.name} », puis « Insérer ».`);
  }

  ui.input.addEventListener("input", () => {
    autosize();
    updateSlash();
  });
  ui.input.addEventListener("keydown", (e) => {
    if (!ui.slashMenu.hidden && slash.items.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        slash.active = (slash.active + (e.key === "ArrowDown" ? 1 : slash.items.length - 1)) % slash.items.length;
        return paintSlash();
      }
      if ((e.key === "Enter" && !e.shiftKey && !e.isComposing) || e.key === "Tab") {
        e.preventDefault();
        return chooseSlash(slash.active);
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        return closeSlash();
      }
    }
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      // « /commande texte » + Entrée : le prompt est inséré (à relire), pas envoyé
      const cmd = parseCommand(ui.input.value.trim());
      const p = cmd && (state.cfg.settings.userPrompts ?? []).find((x) => x.name === cmd.name);
      if (p) return applyPrompt(p, cmd.rest);
      ui.form.requestSubmit();
    }
  });
  ui.input.addEventListener("blur", () => setTimeout(closeSlash, 150));

  // ---- Assistants (feature 016) ------------------------------------------------------------------------
  /** Badge : « 🔒 Local » (assistant confidentiel) ou « local » (fournisseur courant sur cette machine / ce réseau). */
  function updateLocalBadge() {
    const strict = effectiveSettings(state.cfg.settings).localOnly;
    const local = isLocalProvider(currentProvider());
    ui.localBadge.hidden = !strict && !local;
    ui.localBadge.className = strict ? (local ? "badge ok" : "badge error") : "badge";
    ui.localBadge.textContent = strict ? (local ? "🔒 Local" : "🔒 Local requis") : "local";
    ui.localBadge.title = strict
      ? local
        ? "Assistant confidentiel : fournisseur, outils et embeddings locaux uniquement — aucune donnée ne quitte cet ordinateur ou le réseau privé."
        : "Assistant confidentiel : le fournisseur choisi est distant, l'envoi sera bloqué."
      : "Le fournisseur courant est local : les questions ne quittent pas cet ordinateur ou le réseau privé.";
  }

  function renderAssistants() {
    updateLocalBadge();
    const list = state.cfg.settings.assistants ?? [];
    clear(ui.assistant);
    ui.assistant.hidden = !list.length;
    if (!list.length) return;
    ui.assistant.append(el("option", { value: "", text: "⚙️ Par défaut" }), ...list.map((a) => el("option", { value: a.id, text: `${a.emoji || "🤖"} ${a.name || "Sans nom"}` })));
    ui.assistant.value = activeAssistant(state.cfg.settings)?.id ?? "";
  }
  ui.assistant.addEventListener("change", async () => {
    const id = ui.assistant.value || null;
    const a = (state.cfg.settings.assistants ?? []).find((x) => x.id === id) ?? null;
    // Recherche web imposée par l'assistant : accès demandé tout de suite, dans le geste de l'utilisateur
    if (a?.webSearch === "on" && api?.permissions?.request && webOrigins(state.cfg.settings).length)
      Promise.resolve(api.permissions.request({ origins: webOrigins(state.cfg.settings) })).catch(() => false);
    const patch = { activeAssistantId: id };
    if (a?.providerId) {
      const p = enabledProviders().find((x) => x.id === a.providerId);
      if (p) {
        const model = a.model || pickModel(p);
        Object.assign(patch, { activeProviderId: p.id, activeModel: model, modelByProvider: { ...state.cfg.settings.modelByProvider, [p.id]: model } });
        if (state.conv) Object.assign(state.conv, { providerId: p.id, model });
      } else notice(`Le fournisseur de l'assistant « ${a.name} » n'existe plus : le fournisseur courant est conservé.`, "warn");
    }
    if (state.conv) state.conv.assistantId = id;
    await patchSettings(patch);
    renderSelectors();
    updateWebBtn();
    refreshTools(true);
    setStatus(a ? `Assistant « ${a.name} » : appliqué à la prochaine question.` : "Réglages par défaut.");
    if (state.conv?.messages.length) save();
  });
  ui.form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (state.running) stop();
    else send();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (state.panel) closePanel();
    else if (state.running) stop();
  });

  $("btn-new").addEventListener("click", newChat);
  $("btn-history").addEventListener("click", () => openPanel("history"));
  $("btn-tools").addEventListener("click", () => openPanel("tools"));
  ui.btnWeb.addEventListener("click", () => {
    const s = state.cfg.settings;
    const pol = s._policy ?? {};
    if (pol.disableWebSearch || pol.localOnly) return notice("La recherche web est désactivée par votre organisation (Paramètres → bandeau « Réglages gérés par votre organisation »).", "warn"); // feature 035
    const a = activeAssistant(s);
    if (a && a.webSearch !== "inherit") return notice(`La recherche web est ${a.webSearch === "on" ? "activée" : "désactivée"} par l'assistant « ${a.name} » (Paramètres → Prompts et assistants).`, "warn");
    const turnOn = !s.webSearchEnabled;
    // La demande d'autorisation doit partir de façon synchrone depuis le clic.
    const perm =
      turnOn && api?.permissions?.request
        ? Promise.resolve(webOrigins(s).length ? api.permissions.request({ origins: webOrigins(s) }) : true).catch(() => false)
        : Promise.resolve(true);
    perm.then(async (ok) => {
      if (ok === false) return notice("Autorisation d'accès au web refusée : la recherche web reste désactivée.", "warn");
      await patchSettings(turnOn ? { webSearchEnabled: true, toolsEnabled: true } : { webSearchEnabled: false });
      updateWebBtn();
      setStatus(turnOn ? "Recherche web activée." : "Recherche web désactivée.");
      scheduleRefresh();
    });
  });
  $("btn-options").addEventListener("click", openOptions);
  $("btn-tab").addEventListener("click", () => api?.tabs?.create?.({ url: api.runtime.getURL("sidebar/sidebar.html?mode=tab") }));
  globalThis.addEventListener?.("resize", positionPanel);
  globalThis.addEventListener?.("pagehide", () => services.registry.close());

  store.onConfigChanged(async () => {
    state.cfg = await store.loadConfig();
    applyTitle();
    renderLock();
    renderSelectors();
    renderAssistants();
    updateBadge();
    updateWebBtn();
    scheduleRefresh();
    if (!state.conv && !state.running && !ui.messages.querySelector(".msg")) renderWelcome();
  });

  // ---- Démarrage ----------------------------------------------------------------------------------------

  await store.migrateSecrets().catch(() => {}); // clés en clair d'une version antérieure : chiffrées
  state.cfg = await store.loadConfig();
  applyTitle();
  renderLock();
  setBusy(false);
  updateWebBtn();
  renderSelectors();
  renderAssistants();
  // Durée de conservation (feature 030) : conversations trop anciennes supprimées à l'ouverture
  const purged = await store.purgeOldConversations(state.cfg.settings.retentionDays ?? 0).catch(() => 0);
  const last = await loadLastConversation();
  if (last) {
    state.conv = last;
    renderConversation();
    renderSelectors();
  } else {
    renderWelcome();
  }
  if (purged) notice(`${purged} conversation(s) de plus de ${state.cfg.settings.retentionDays} jours supprimée(s) (durée de conservation, Paramètres → Général).`);
  refreshModelsIfNeeded(currentProvider());
  refreshTools();

  myWindowId = (await ext()?.windows?.getCurrent?.().catch(() => null))?.id ?? null;
  ext()?.storage?.onChanged?.addListener((changes, area) => {
    if (area === "session" && changes.pendingAction?.newValue) consumePending();
  });
  await consumePending().catch(() => {});

  return { state, ui, services, send, stop, newChat, openPanel, refreshTools, handlePending, capture, setPageContext, flush: () => saving };
}

if (!globalThis.__AICHAT_NO_AUTOINIT__) init();
