import { test, expect, seedProvider } from "./fixtures.mjs";

test("titre configurable : appliqué aux paramètres et au popup", async ({ page }) => {
  await seedProvider(page, { appTitle: "Assistant Juridique" });
  await page.goto("/options/options.html#general");
  await expect(page).toHaveTitle("Assistant Juridique — Paramètres");
  const input = page.locator(".field", { hasText: "Titre de l'application" }).locator("input");
  await input.fill("Mon assistant");
  await input.press("Tab");
  await expect(page).toHaveTitle("Mon assistant — Paramètres");

  await page.goto("/sidebar/sidebar.html?mode=popup");
  await expect(page).toHaveTitle("Mon assistant");
  await expect(page.locator("#app-title")).toBeVisible();
  await expect(page.locator("#app-title")).toHaveText("Mon assistant");
  await page.goto("/sidebar/sidebar.html");
  await expect(page.locator("#app-title")).toBeHidden(); // barre latérale : titre affiché par Firefox
});

test("affichage : pas de débordement horizontal à la largeur d'une barre latérale", async ({ page }) => {
  await seedProvider(page);
  await page.reload();
  for (const w of [320, 420]) {
    await page.setViewportSize({ width: w, height: 700 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `largeur ${w}px`).toBeLessThanOrEqual(0);
  }
});
