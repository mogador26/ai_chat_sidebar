import { test, expect, seedProvider, mockRequests } from "./fixtures.mjs";
import { fileURLToPath } from "node:url";

const chats = async (request) => (await mockRequests(request)).filter((r) => r.path === "/mock/v1/chat/completions");

test("page : bouton « Page » — autorisation demandée, puce, question envoyée avec le contexte délimité", async ({ page, request }) => {
  await seedProvider(page);
  await page.reload();
  await page.evaluate(() => (window.__e2e.activePage = { title: "Guide des freins", url: "https://garage.example/freins", selection: "", text: "Les plaquettes s'usent : contrôle tous les 20 000 km." }));
  await page.locator("#btn-page").click();
  await expect(page.locator(".ctx-chip")).toContainText("📄 Guide des freins");
  expect(await page.evaluate(() => window.__e2e.permissions)).toEqual([{ origins: ["<all_urls>"] }]);
  await page.locator("#input").fill("Quand contrôler les plaquettes ?");
  await page.locator("#input").press("Enter");
  await expect(page.locator(".msg.user .ctx-ref")).toHaveAttribute("href", "https://garage.example/freins");
  await expect(page.locator(".ctx-chip")).toHaveCount(0);
  await expect.poll(async () => (await chats(request)).length).toBe(1);
  const last = (await chats(request))[0].body.messages.at(-1).content;
  expect(last).toContain("Quand contrôler les plaquettes ?");
  expect(last).toContain("<contexte_page>\nLes plaquettes s'usent");
});

test("page : action du menu contextuel déposée par le script de fond (autre page) → Expliquer envoyé dans la barre latérale", async ({ page, context, request }) => {
  await seedProvider(page);
  await page.reload();
  await expect(page.locator("#provider")).toHaveValue("p_e2e");
  // Le script de fond écrit dans storage.session depuis un autre contexte : simulé par une seconde page de l'extension
  const bg = await context.newPage();
  await bg.goto("/sidebar/sidebar.html?mode=popup");
  await bg.evaluate(() =>
    browser.storage.session.set({
      pendingAction: { id: "e2e-1", action: "explain", ts: Date.now(), windowId: 1, title: "Cours", url: "https://cours.example/", selection: "La mitochondrie produit l'énergie de la cellule.", text: "", unreadable: false },
    })
  );
  await expect(page.locator(".msg.user .bubble").first()).toContainText("Explique ce passage simplement.");
  await expect(page.locator(".msg.user .ctx-ref")).toContainText("✂️ Sélection · Cours");
  await expect.poll(async () => (await chats(request)).length).toBe(1);
  expect((await chats(request))[0].body.messages.at(-1).content).toContain("La mitochondrie produit l'énergie de la cellule.");
  // Consommée une seule fois
  expect(await page.evaluate(async () => (await browser.storage.session.get("pendingAction")).pendingAction)).toBeUndefined();
});

test("base documentaire : import d'un PDF et d'un DOCX dans le vrai navigateur (pdf.js embarqué)", async ({ page }) => {
  await page.goto("/options/options.html#rag");
  await page.getByPlaceholder(/Nom de la nouvelle collection/).fill("Manuels");
  await page.getByRole("button", { name: "Créer" }).click();
  await expect(page.locator("[data-form=documents]")).toBeVisible(); // collection créée : ses documents sont affichés
  const fx = (n) => fileURLToPath(new URL(`../tests/fixtures/${n}`, import.meta.url));
  await page.locator("[data-form=documents] input[type=file]").setInputFiles([fx("doc.pdf"), fx("doc.docx"), fx("scan.pdf")]);
  const log = page.locator("[data-form=documents] .log li");
  await expect(log.filter({ hasText: "doc.pdf" })).toHaveClass("ok", { timeout: 20_000 });
  await expect(log.filter({ hasText: "doc.pdf" })).toContainText("PDF : 2 page(s)");
  await expect(log.filter({ hasText: "doc.docx" })).toHaveClass("ok");
  await expect(log.filter({ hasText: "scan.pdf" })).toHaveClass("error");
  await expect(log.filter({ hasText: "scan.pdf" })).toContainText("scanné");
  await expect(page.locator(".docs tbody tr")).toHaveCount(2);
});
