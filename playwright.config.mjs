// Tests de bout en bout : les vraies pages de l'extension dans de vrais navigateurs (Chromium et Firefox),
// avec une API d'extension minimale (e2e/shim.js) et une API LLM simulée (e2e/server.mjs).
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT || 4173);
const browsers = (process.env.E2E_BROWSERS || "chromium,firefox").split(",").map((s) => s.trim()).filter(Boolean);

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.spec.mjs",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "fr-FR",
    permissions: [],
  },
  projects: browsers.map((name) => ({ name, use: { ...devices[name === "firefox" ? "Desktop Firefox" : "Desktop Chrome"], viewport: { width: 420, height: 800 } } })),
  webServer: {
    command: `node e2e/server.mjs`,
    url: `http://localhost:${PORT}/sidebar/sidebar.html`,
    reuseExistingServer: !process.env.CI,
    env: { E2E_PORT: String(PORT) },
  },
});
