// Feature 016 : prompts personnels (commandes /) et assistants.
import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PROMPTS, parseCommand, matchPrompts, expandPrompt, activeAssistant, effectiveSettings, applyAssistantToConfig, newAssistant, newPrompt } from "../lib/assistants.js";

test("commandes / : analyse, filtre par préfixe (sans accents), exemples fournis", () => {
  assert.deepEqual(parseCommand("/trad bonjour à tous"), { name: "trad", rest: "bonjour à tous" });
  assert.deepEqual(parseCommand("/resume"), { name: "resume", rest: "" });
  assert.equal(parseCommand("pas une commande"), null);
  assert.equal(parseCommand("/a\nb"), null, "une seule ligne");
  assert.ok(DEFAULT_PROMPTS.length >= 4);
  assert.deepEqual(matchPrompts(DEFAULT_PROMPTS, "/tr").map((p) => p.name), ["traduire"]);
  assert.deepEqual(matchPrompts(DEFAULT_PROMPTS, "/").map((p) => p.name), DEFAULT_PROMPTS.map((p) => p.name));
  assert.deepEqual(matchPrompts(DEFAULT_PROMPTS, "/RÉS").map((p) => p.name), ["resume"]);
  assert.deepEqual(matchPrompts(DEFAULT_PROMPTS, "/traduire du texte"), [], "liste fermée une fois la commande suivie d'un espace");
});

test("variables : {date}, {heure}, {saisie} ; {page} et {sélection} demandent de joindre le contexte", () => {
  const now = new Date(2026, 11, 11, 9, 5);
  const a = expandPrompt(newPrompt({ name: "x", text: "Le {date} à {heure} : traduis « {saisie} »." }), { rest: "hello", now });
  assert.equal(a.text, "Le 11 décembre 2026 à 09:05 : traduis « hello ».");
  assert.equal(a.attach, null);
  const b = expandPrompt(newPrompt({ name: "y", text: "Résume {page} en 3 points." }), { now });
  assert.deepEqual(b, { text: "Résume la page jointe en 3 points.", attach: "page" });
  const c = expandPrompt(newPrompt({ name: "z", text: "Corrige {sélection} puis {selection}." }), { now });
  assert.deepEqual(c, { text: "Corrige l'extrait joint puis l'extrait joint.", attach: "selection" });
  assert.equal(expandPrompt(newPrompt({ name: "w", text: "{inconnue} reste" }), { now }).text, "{inconnue} reste");
  // Sans {saisie}, le texte tapé après la commande est ajouté à la fin
  assert.equal(expandPrompt(newPrompt({ name: "v", text: "Corrige :" }), { rest: "un texte", now }).text, "Corrige :\n\nun texte");
});

test("assistants : réglages effectifs (prompt, collections, web, serveurs MCP) ; jamais la confirmation des outils", () => {
  const a = newAssistant({ id: "a1", name: "Juriste", systemPrompt: "Tu es juriste.", ragCollectionIds: ["c2"], webSearch: "off", mcpServerIds: ["s2"], providerId: "p2", model: "m9" });
  const base = { systemPrompt: "Défaut", ragCollectionIds: ["c1"], webSearchEnabled: true, toolsEnabled: false, confirmTools: true, assistants: [a], activeAssistantId: null };
  assert.equal(activeAssistant(base), null);
  assert.equal(effectiveSettings(base), base);
  const on = { ...base, activeAssistantId: "a1" };
  const e = effectiveSettings(on);
  assert.equal(e.systemPrompt, "Tu es juriste.");
  assert.deepEqual(e.ragCollectionIds, ["c2"]);
  assert.equal(e.webSearchEnabled, false);
  assert.deepEqual(e.mcpServerIds, ["s2"]);
  assert.equal(e.confirmTools, true);
  // Hériter : rien n'est remplacé
  const inherit = effectiveSettings({ ...base, activeAssistantId: "b", assistants: [newAssistant({ id: "b", name: "B" })] });
  assert.deepEqual([inherit.systemPrompt, inherit.ragCollectionIds, inherit.webSearchEnabled, inherit.mcpServerIds], ["Défaut", ["c1"], true, undefined]);
  // Web activé par l'assistant : les outils doivent l'être aussi
  const web = effectiveSettings({ ...base, activeAssistantId: "w", assistants: [newAssistant({ id: "w", name: "W", webSearch: "on" })] });
  assert.deepEqual([web.webSearchEnabled, web.toolsEnabled], [true, true]);
  // Configuration pour le registre d'outils : serveurs MCP filtrés
  const cfg = applyAssistantToConfig({ mcpServers: [{ id: "s1" }, { id: "s2" }], settings: on });
  assert.deepEqual(cfg.mcpServers.map((s) => s.id), ["s2"]);
  assert.equal(cfg.settings.systemPrompt, "Tu es juriste.");
});

test("assistant confidentiel : web coupé, seuls les services locaux restent (feature 023)", () => {
  const a = newAssistant({ id: "c", name: "Confidentiel", localOnly: true });
  const cfg = applyAssistantToConfig({
    mcpServers: [{ id: "m1", url: "https://mcp.example/mcp" }, { id: "m2", url: "http://localhost:3000/mcp" }],
    remoteRag: [{ id: "r1", url: "http://192.168.1.4/rag" }, { id: "r2", url: "https://rag.example/q" }],
    settings: { webSearchEnabled: true, assistants: [a], activeAssistantId: "c" },
  });
  assert.equal(cfg.settings.localOnly, true);
  assert.equal(cfg.settings.webSearchEnabled, false);
  assert.deepEqual(cfg.mcpServers.map((s) => s.id), ["m2"]);
  assert.deepEqual(cfg.remoteRag.map((s) => s.id), ["r1"]);
});
