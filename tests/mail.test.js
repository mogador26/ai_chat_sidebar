// Envoi par e-mail : lien mailto (RFC 6068), validation des adresses, objet et corps proposés.
import test from "node:test";
import assert from "node:assert/strict";
import { buildMailto, parseAddresses, suggestSubject, composeBody } from "../lib/mail.js";

test("adresses : séparateurs multiples, adresses invalides signalées", () => {
  assert.deepEqual(parseAddresses(" a@b.fr, c.d+tag@exemple.co.uk; e@f.org  "), { valid: ["a@b.fr", "c.d+tag@exemple.co.uk", "e@f.org"], invalid: [] });
  assert.deepEqual(parseAddresses("pas-une-adresse, x@y"), { valid: [], invalid: ["pas-une-adresse", "x@y"] });
  assert.deepEqual(parseAddresses(""), { valid: [], invalid: [] });
});

test("mailto : encodage, sauts de ligne CRLF, pas d'injection d'en-têtes", () => {
  const url = buildMailto({ to: ["a@b.fr", "c@d.fr"], cc: ["e@f.fr"], subject: "Résumé & suite\nBcc: pirate@x.fr", body: "Ligne 1\nLigne 2 ? = & #" });
  assert.equal(url, "mailto:a%40b.fr,c%40d.fr?cc=e%40f.fr&subject=R%C3%A9sum%C3%A9%20%26%20suite%20Bcc%3A%20pirate%40x.fr&body=Ligne%201%0D%0ALigne%202%20%3F%20%3D%20%26%20%23");
  const back = new URL(url);
  assert.equal(back.searchParams.get("body"), "Ligne 1\r\nLigne 2 ? = & #");
  assert.equal(back.searchParams.get("subject"), "Résumé & suite Bcc: pirate@x.fr"); // reste dans l'objet
  assert.equal(back.searchParams.get("bcc"), null);
  assert.throws(() => buildMailto({ to: ["a@b.fr?bcc=x@y.fr"] }), /invalide/);
  assert.equal(buildMailto({ to: [] , subject: "S" }), "mailto:?subject=S");
});

test("objet et corps proposés", () => {
  assert.equal(suggestSubject("Quels sont les **délais** de\n#paiement ?", "x"), "Quels sont les délais de paiement ?");
  assert.equal(suggestSubject("", "Réponse"), "Réponse");
  assert.equal(suggestSubject("a".repeat(100), "").length, 78);
  assert.equal(composeBody({ question: "Q ?", answer: " R. ", includeQuestion: true }), "Question :\nQ ?\n\nRéponse :\nR.");
  assert.equal(composeBody({ question: "Q ?", answer: "R.", includeQuestion: false }), "R.");
});
