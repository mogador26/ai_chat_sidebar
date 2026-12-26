// Feature 038 : prompts à variables.
import test from "node:test";
import assert from "node:assert/strict";
import { promptVariables, fillPrompt, expandPrompt } from "../lib/assistants.js";

const T = "Courrier à {destinataire} sur {objet=demande de congé}, ton {ton:formel|amical|neutre}.\nContexte : {contexte+}\nRappel : {destinataire} — {date} {saisie} {sélection}\nCode : {\"a\": 1} function f() { return 1; }";

test("variables détectées : champ, défaut, choix, multiligne ; une fois chacune ; prédéfinies et JSON ignorés", () => {
  assert.deepEqual(promptVariables(T), [
    { name: "destinataire", kind: "text", default: "", options: null },
    { name: "objet", kind: "text", default: "demande de congé", options: null },
    { name: "ton", kind: "select", default: "formel", options: ["formel", "amical", "neutre"] },
    { name: "contexte", kind: "textarea", default: "", options: null },
  ]);
  assert.deepEqual(promptVariables("Résume {page} en 5 points."), []);
});

test("remplissage puis expansion : valeurs insérées partout, prédéfinies traitées ensuite", () => {
  const filled = fillPrompt(T, { destinataire: "Mme Durand", objet: "congés d'été", ton: "amical", contexte: "ligne 1\nligne 2" });
  assert.match(filled, /^Courrier à Mme Durand sur congés d'été, ton amical\.\nContexte : ligne 1\nligne 2\nRappel : Mme Durand — \{date\} \{saisie\} \{sélection\}/);
  assert.match(filled, /\{"a": 1\} function f\(\) \{ return 1; \}/);
  const { text, attach } = expandPrompt({ text: filled }, { rest: "", now: new Date(2026, 11, 26) });
  assert.match(text, /Rappel : Mme Durand — 26 décembre 2026/);
  assert.equal(attach, "selection");
});
