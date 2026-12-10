// Outils communs des tests de bout en bout.
import { test as base, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";

export const MOCK = "http://localhost:" + (process.env.E2E_PORT || 4173) + "/mock/v1";
export const TOKEN = "sk-e2e-secret-123";
const SHIM = fileURLToPath(new URL("./shim.js", import.meta.url));

export const test = base.extend({
  // Chaque test : contexte neuf (stockage vide), API d'extension simulée injectée dans toutes les pages
  context: async ({ context, request }, use) => {
    await context.addInitScript({ path: SHIM });
    await request.post("/mock/_reset");
    await use(context);
  },
});
export { expect };

/** Pré-enregistre un fournisseur (token en clair : il est chiffré à l'ouverture, comme une ancienne version). */
export async function seedProvider(page, extra = {}) {
  await page.goto("/sidebar/sidebar.html");
  await page.evaluate(
    ([mock, token, extra]) => {
      localStorage.setItem(
        "ext.local:providers",
        JSON.stringify([{ id: "p_e2e", name: "Mock E2E", type: "openai", baseUrl: mock, token, headers: {}, defaultModel: "llama-3.3-70b", models: [], enabled: true }])
      );
      localStorage.setItem("ext.local:settings", JSON.stringify({ activeProviderId: "p_e2e", ...extra }));
    },
    [MOCK, TOKEN, extra]
  );
}

export async function mockRequests(request) {
  return (await request.get("/mock/_requests")).json();
}

/** Envoie un message dans la barre latérale et attend la fin de la réponse. */
export async function ask(page, text) {
  await page.locator("#input").fill(text);
  await page.locator("#input").press("Enter");
  await expect(page.locator(".msg.assistant").last()).not.toHaveClass(/empty/);
  await expect(page.locator("#send")).toBeEnabled({ timeout: 15_000 });
  await expect(page.locator("#send")).not.toHaveClass(/stop/);
}
