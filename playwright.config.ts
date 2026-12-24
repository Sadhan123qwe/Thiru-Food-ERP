import { defineConfig } from "@playwright/test";
import { E2E_URL } from "./tests/e2e/settings";

/** Runs against the production build (`npm run build` first) and its own database, foods_e2e. */
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "*.spec.ts",
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    baseURL: E2E_URL,
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
    // Set E2E_CHANNEL=chrome or msedge to use an installed browser instead of Playwright's own.
    channel: process.env.E2E_CHANNEL || undefined,
    locale: "en-IN",
    viewport: { width: 1360, height: 850 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: { command: "npx tsx tests/e2e/serve.ts", url: `${E2E_URL}/api/health`, timeout: 90_000, reuseExistingServer: false, stdout: "ignore", stderr: "pipe" },
});
