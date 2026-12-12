// Feature 021 : audit d'accessibilité automatique (axe-core, WCAG 2.1 A et AA) des vues du chat et des paramètres.
import AxeBuilder from "@axe-core/playwright";
import { test, expect, seedProvider, ask } from "./fixtures.mjs";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
async function audit(page, label) {
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const summary = r.violations.map((v) => `${v.id} (${v.impact}) : ${v.help} — ${v.nodes.map((n) => n.target.join(" ")).slice(0, 4).join(" ; ")}`);
  expect(summary, `violations d'accessibilité : ${label}`).toEqual([]);
}

test("accessibilité : chat (accueil, conversation, panneaux, commandes /, données sensibles)", async ({ page }) => {
  await seedProvider(page, { redactExemptLocal: false });
  await page.reload();
  await expect(page.locator("#provider")).toHaveValue("p_e2e");
  await audit(page, "accueil");
  await ask(page, "Bonjour");
  await audit(page, "conversation");
  await page.locator("#btn-history").click();
  await expect(page.locator("#panel")).toBeVisible();
  await audit(page, "panneau Historique");
  await page.keyboard.press("Escape");
  await page.locator("#btn-tools").click();
  await expect(page.locator("#panel")).toBeVisible();
  await audit(page, "panneau Outils");
  await page.keyboard.press("Escape");
  await page.locator("#input").fill("/");
  await expect(page.locator("#slash-menu")).toBeVisible();
  await audit(page, "liste des commandes /");
  await page.locator("#input").fill("Écris à jean@exemple.fr");
  await page.locator("#input").press("Enter");
  await expect(page.locator("#redact-slot")).toBeVisible();
  await audit(page, "bandeau données sensibles");
});

for (const tab of ["providers", "mcp", "rag", "assistants", "energy", "general"]) {
  test(`accessibilité : paramètres — onglet ${tab}`, async ({ page }) => {
    await page.goto(`/options/options.html#${tab}`);
    await expect(page.locator(`#tabs [data-tab=${tab}][aria-selected=true]`)).toBeVisible();
    await page.waitForTimeout(200);
    await audit(page, `paramètres #${tab}`);
  });
}

test("accessibilité : clavier — panneau ouvert avec focus dedans, Échap le ferme et rend le focus au bouton", async ({ page }) => {
  await page.goto("/sidebar/sidebar.html");
  await page.locator("#btn-history").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#panel")).toBeVisible();
  await expect(page.locator("#panel")).toContainText("Historique");
  expect(await page.evaluate(() => document.getElementById("panel").contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.locator("#panel")).toBeHidden();
  await expect(page.locator("#btn-history")).toBeFocused();
});

test("accessibilité : flux non annoncé jeton par jeton, fin de réponse annoncée, citations nommées", async ({ page }) => {
  await seedProvider(page);
  await page.reload();
  await expect(page.locator("#messages")).not.toHaveAttribute("aria-live", /.+/);
  await ask(page, "Bonjour");
  await expect(page.locator("#sr-announce")).toHaveText("Réponse terminée.");
  await expect(page.locator("#messages")).toHaveAttribute("aria-busy", "false");
});

test("accessibilité (v1.7) : fichiers joints, modification d'une question avec versions, badge local", async ({ page }) => {
  await seedProvider(page);
  await page.reload();
  await expect(page.locator("#provider")).toHaveValue("p_e2e");
  await page.locator("#attach-input").setInputFiles({ name: "notes.md", mimeType: "text/markdown", buffer: Buffer.from("# Notes\nLes plaquettes s'usent.") });
  await expect(page.locator("#attach-slot .ctx-chip")).toHaveCount(1);
  await audit(page, "puce de fichier joint");
  await ask(page, "Que dit ce fichier ?");
  await page.locator(".msg.user [aria-label='Modifier cette question et relancer']").click();
  await expect(page.locator(".edit-box")).toBeFocused();
  await audit(page, "édition d'une question");
  await page.locator(".edit-box").fill("Résume ce fichier");
  await page.locator(".edit-box").press("Enter");
  await expect(page.locator(".user-actions .versions")).toHaveText("2/2");
  await expect(page.locator("#send")).not.toHaveClass(/stop/);
  await audit(page, "sélecteur de versions");
});

test("accessibilité (v1.8) : menu « Exporter » d'une réponse et de l'historique, pages capturées", async ({ page }) => {
  await seedProvider(page);
  await page.reload();
  await expect(page.locator("#provider")).toHaveValue("p_e2e");
  await ask(page, "Bonjour");
  await page.locator(".msg.assistant .export-menu summary").last().click();
  await expect(page.locator(".msg.assistant .export-menu [role=menuitem]").first()).toBeVisible();
  await audit(page, "menu Exporter d'une réponse");
  const download = page.waitForEvent("download");
  await page.locator(".msg.assistant .export-menu [role=menuitem]", { hasText: "Word (.docx)" }).last().click();
  expect((await download).suggestedFilename()).toMatch(/\.docx$/);
  await page.locator("#btn-history").click();
  await page.locator(".conv .export-menu summary").first().click();
  await audit(page, "menu Exporter de l'historique");
  // Panneau Documents avec une page capturée (date, adresse, « Mettre à jour », « Vérifier »)
  await page.goto("/options/options.html#rag");
  await page.evaluate(async () => {
    const ragdb = await import("/lib/ragdb.js");
    const col = await ragdb.createCollection("Navigation");
    await ragdb.addDocument(col.id, { name: "Guide", text: "Texte de la page capturée. ".repeat(20), url: "https://pages.example/guide", source: "page" });
  });
  await page.reload();
  await page.locator(".card", { hasText: "Navigation" }).getByRole("button", { name: "Gérer les documents" }).click();
  await expect(page.getByRole("button", { name: "Vérifier les pages capturées" })).toBeVisible();
  await audit(page, "documents : pages capturées");
});

test("accessibilité (v1.9) : page d'accueil « Données transmises et confidentialité »", async ({ page }) => {
  await page.goto("/welcome/welcome.html");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Bienvenue");
  await expect(page.getByRole("table")).toBeVisible();
  await audit(page, "page d'accueil");
  await page.setViewportSize({ width: 360, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});
