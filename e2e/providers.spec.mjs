import { test, expect, MOCK, TOKEN, mockRequests } from "./fixtures.mjs";

test("paramètres : ajouter un fournisseur, charger ses modèles, clé chiffrée et masquée", async ({ page, request }) => {
  await page.goto("/options/options.html");
  await page.getByRole("button", { name: "+ Ajouter un fournisseur" }).click();
  const form = page.locator("[data-form=provider]");
  // Champ dont l'intitulé est exactement `label`
  const input = (label) => form.locator(".field").filter({ has: page.locator(".label", { hasText: new RegExp(`^${label}$`) }) }).locator("input").first();
  await input("Nom").fill("Mock E2E");
  await input("URL de base de l'API").fill(MOCK);
  await input("Token / clé d'API").fill(TOKEN);
  await form.getByRole("button", { name: "Tester et charger les modèles" }).click();
  await expect(form).toContainText("Connexion réussie : 2 modèle(s) de discussion disponible(s) (+ 1 d'embeddings");
  // Le modèle par défaut est un modèle de discussion, jamais le modèle d'embeddings (1er par ordre alphabétique)
  await expect(input("Modèle par défaut")).toHaveValue("llama-3.3-70b");
  await form.getByRole("button", { name: "Enregistrer" }).click();

  const card = page.locator(".card[data-id]").first();
  await expect(card).toContainText("Mock E2E");
  await expect(card.locator(".token-value")).toHaveText("sk-e…-123");
  await card.getByRole("button", { name: "Afficher" }).click();
  await expect(card.locator(".token-value")).toHaveText(TOKEN);

  // Autorisation d'accès demandée pour l'origine du serveur ; clé jamais stockée en clair
  const perms = await page.evaluate(() => window.__e2e.permissions);
  expect(perms.some((p) => p.origins?.some((o) => o.startsWith("http://localhost/")))).toBeTruthy();
  const raw = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(raw).not.toContain(TOKEN);
  expect(raw).toContain("enc:v1:");
  const reqs = await mockRequests(request);
  expect(reqs.find((r) => r.path === "/mock/v1/models").auth).toBe(`Bearer ${TOKEN}`);
});
