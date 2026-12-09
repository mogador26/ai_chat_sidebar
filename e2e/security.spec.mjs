import { test, expect, seedProvider, ask } from "./fixtures.mjs";

test("sécurité : le HTML et les liens javascript: d'une réponse ne sont jamais exécutés", async ({ page }) => {
  const dialogs = [];
  page.on("dialog", (d) => (dialogs.push(d.message()), d.dismiss()));
  await seedProvider(page);
  await page.reload();
  await ask(page, "xss");
  const answer = page.locator(".msg.assistant").last();
  await expect(answer.locator("strong")).toHaveText("texte sûr");
  await expect(answer).toContainText('<img src=x onerror="window.__xss=1">'); // affiché comme texte
  await expect(answer.locator("img, script")).toHaveCount(0);
  await expect(answer.locator('a[href^="javascript:"]')).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  expect(dialogs).toEqual([]);
});

test("sécurité : mot de passe principal — clés verrouillées, envoi bloqué, déverrouillage", async ({ page, context, request }) => {
  await seedProvider(page);
  // Définir le mot de passe dans les paramètres
  const options = await context.newPage();
  await options.goto("/options/options.html#general");
  const pw = options.locator("input[autocomplete=new-password]");
  await pw.nth(0).fill("motdepasse-e2e");
  await pw.nth(1).fill("motdepasse-e2e");
  await options.getByRole("button", { name: "Protéger par mot de passe" }).click();
  await expect(options.getByText("déverrouillées pour cette session")).toBeVisible({ timeout: 20_000 });
  await options.getByRole("button", { name: "Verrouiller maintenant" }).click();
  await expect(options.locator(".lock-banner")).toBeVisible();

  // Barre latérale : bandeau, aucun envoi tant que verrouillé
  await page.reload();
  await page.locator("#input").fill("Bonjour");
  await page.locator("#input").press("Enter");
  const lock = page.locator(".notice.lock");
  await expect(lock).toContainText("Clés API verrouillées");
  expect((await (await request.get("/mock/_requests")).json()).filter((r) => r.path.endsWith("/chat/completions"))).toHaveLength(0);
  await lock.locator("input").fill("faux");
  await lock.getByRole("button", { name: "Déverrouiller" }).click();
  await expect(lock).toContainText("Mot de passe incorrect");
  await lock.locator("input").fill("motdepasse-e2e");
  await lock.getByRole("button", { name: "Déverrouiller" }).click();
  await expect(page.locator(".notice.lock")).toHaveCount(0, { timeout: 20_000 });
  await ask(page, "Bonjour");
  await expect(page.locator(".msg.assistant").last().locator("strong")).toHaveText("premier");
  // Les paramètres, ouverts dans un autre onglet, se déverrouillent aussi
  await expect(options.locator(".lock-banner")).toHaveCount(0);
});
