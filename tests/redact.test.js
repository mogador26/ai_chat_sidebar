// Feature 014 : détection et masquage des données sensibles avant envoi.
import test from "node:test";
import assert from "node:assert/strict";
import { findSensitive, redact, restoreMarkers, summarize, isLocalProvider } from "../lib/redact.js";

const types = (t) => findSensitive(t).map((f) => [f.type, f.value]);

test("détection : e-mail, téléphones, IBAN valide, NIR valide, carte (Luhn), clés d'API, IP", () => {
  const t =
    "Écris à jean.dupont@exemple.fr ou appelle le 06 12 34 56 78 / +33 1 23 45 67 89. " +
    "IBAN FR76 3000 6000 0112 3456 7890 189, NIR 1 85 05 78 006 084 91, carte 4970 1012 3456 7802. " +
    "Clé sk-proj-AbCdEf0123456789AbCdEf0123 et ghp_abcdefghijklmnopqrstuvwxyz0123456789, serveur 192.168.1.20.";
  assert.deepEqual(types(t), [
    ["email", "jean.dupont@exemple.fr"],
    ["phone", "06 12 34 56 78"],
    ["phone", "+33 1 23 45 67 89"],
    ["iban", "FR76 3000 6000 0112 3456 7890 189"],
    ["nir", "1 85 05 78 006 084 91"],
    ["card", "4970 1012 3456 7802"],
    ["secret", "sk-proj-AbCdEf0123456789AbCdEf0123"],
    ["secret", "ghp_abcdefghijklmnopqrstuvwxyz0123456789"],
    ["ip", "192.168.1.20"],
  ]);
});

test("pas de faux positifs : IBAN / NIR / carte invalides, dates, montants, numéros de version", () => {
  const t =
    "IBAN FR76 3000 6000 0112 3456 7890 188, NIR 1 85 05 78 006 084 36, carte 4970 1012 3456 7808, " +
    "le 12/03/2024 à 14:30, 1 234 567,89 €, version 1.4.4, commande 2026-12-11, réf. 123456.";
  assert.deepEqual(types(t), []);
});

test("masquage : marqueurs stables par valeur, table conservée, restauration dans les réponses", () => {
  const map = {};
  const a = redact("Mail a@b.fr, puis A@B.fr et c@d.fr ; IBAN FR7630006000011234567890189", map);
  assert.equal(a.text, "Mail [E-MAIL 1], puis [E-MAIL 1] et [E-MAIL 2] ; IBAN [IBAN 1]");
  assert.equal(a.count, 4);
  // Message suivant : même valeur → même marqueur ; nouvelle valeur → numéro suivant
  const b = redact("Relance a@b.fr et e@f.fr", map);
  assert.equal(b.text, "Relance [E-MAIL 1] et [E-MAIL 3]");
  assert.deepEqual(map["[E-MAIL 3]"], "e@f.fr");
  // Un texte déjà masqué n'est pas re-signalé
  assert.deepEqual(findSensitive(b.text), []);
  const parts = restoreMarkers("Je réponds à [E-MAIL 1] et [IBAN 1] ; [E-MAIL 9] inconnu.", map);
  assert.deepEqual(parts, ["Je réponds à ", { marker: "[E-MAIL 1]", value: "a@b.fr" }, " et ", { marker: "[IBAN 1]", value: "FR7630006000011234567890189" }, " ; [E-MAIL 9] inconnu."]);
});

test("résumé pour le bandeau, fournisseur local", () => {
  assert.equal(summarize(findSensitive("a@b.fr c@d.fr 06 12 34 56 78")), "2 adresses e-mail, 1 numéro de téléphone");
  assert.equal(isLocalProvider({ baseUrl: "http://localhost:11434/v1" }), true);
  assert.equal(isLocalProvider({ baseUrl: "http://192.168.1.5:8080" }), true);
  assert.equal(isLocalProvider({ baseUrl: "https://api.openai.com/v1" }), false);
});
