import { test, expect, seedProvider, mockRequests, ask, TOKEN } from "./fixtures.mjs";

test("chat : sélection du modèle, réponse en flux rendue en Markdown, indicateur énergie / CO₂", async ({ page, request }) => {
  await seedProvider(page);
  await page.reload();
  await expect(page.locator("#provider")).toHaveValue("p_e2e");
  // ↻ : la liste vient de l'API, sans le modèle d'embeddings
  await page.locator("#btn-models").click();
  await expect(page.locator("#model option")).toHaveText(["llama-3.3-70b", "mistral-small", "Autre modèle…"]);
  await page.locator("#model").selectOption("mistral-small");

  await ask(page, "Bonjour");
  const answer = page.locator(".msg.assistant").last();
  await expect(answer.locator("strong")).toHaveText("premier");
  await expect(answer.locator("li", { hasText: "point" })).toHaveCount(2);
  await expect(answer.locator("pre code")).toContainText("console.log(42);");
  await expect(answer.locator(".energy summary")).toHaveText(/^⚡ .+ Wh · .+ g CO₂e \(EcoLogits\) — comme une ampoule LED de 10 W allumée/);
  await answer.locator(".energy summary").click();
  await expect(answer.locator(".energy-body")).toContainText("480 tokens générés");

  const chat = (await mockRequests(request)).filter((r) => r.path === "/mock/v1/chat/completions");
  expect(chat).toHaveLength(1);
  expect(chat[0].body.model).toBe("mistral-small");
  expect(chat[0].auth).toBe(`Bearer ${TOKEN}`);

  // La conversation est conservée à la réouverture
  await page.reload();
  await expect(page.locator(".msg.assistant").last().locator("strong")).toHaveText("premier");
});

test("chat : envoyer une réponse par e-mail ouvre la messagerie avec le brouillon", async ({ page }) => {
  await seedProvider(page);
  await page.reload();
  await ask(page, "Quel est le délai de paiement ?");
  const answer = page.locator(".msg.assistant").last();
  await answer.locator(".mail-btn").click();
  const form = answer.locator(".mail-form");
  await expect(form.locator("label", { hasText: "Objet" }).locator("input")).toHaveValue("Quel est le délai de paiement ?");
  await form.locator("label", { hasText: "À" }).locator("input").fill("compta@exemple.fr");
  await form.getByRole("button", { name: "Ouvrir dans ma messagerie" }).click();
  await expect.poll(() => page.evaluate(() => window.__e2e.opened.length)).toBe(1);
  const url = new URL(await page.evaluate(() => window.__e2e.opened[0]));
  expect(url.protocol).toBe("mailto:");
  expect(decodeURIComponent(url.pathname)).toBe("compta@exemple.fr");
  expect(url.searchParams.get("body")).toContain("Question :\r\nQuel est le délai de paiement ?");
});
