import { defineConfig } from "playwright/test";

/**
 * End-to-end tests run against the running local dev stack
 * (`scripts/dev-up.sh` / docker compose): the app on localhost:4000 and
 * Mailpit on 11125, with the seeded demo workspace. CI does not run them
 * yet (it would need Mailpit and a seeded database); that is Phase 10.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:4000",
  },
});
