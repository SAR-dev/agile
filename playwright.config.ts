import { defineConfig } from "playwright/test";

/**
 * End-to-end tests run against the running local dev stack
 * (`scripts/dev-up.sh` / docker compose): the app on localhost:4000 and
 * Mailpit on 11125 (override with MAILPIT_URL), with the seeded demo workspace.
 * CI starts its own Postgres, RustFS, Mailpit, app and worker for the e2e job.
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
