import { defineConfig } from "playwright/test";

/**
 * End-to-end tests run against the running local dev stack
 * (`scripts/dev-up.sh` / docker compose): the app on localhost:4000 and
 * Mailpit on 11125 (override with MAILPIT_URL), with the seeded demo workspace.
 * CI starts its own Postgres, RustFS, Mailpit, app and worker for the e2e job.
 * Set E2E_WEBKIT=1 to also run the three cross-browser smoke specs in WebKit.
 * WebKit rejects the Secure __Host-session cookie on plain http://localhost,
 * so WebKit runs need an HTTPS base URL (CI runs Chromium only).
 */
const withWebkit = process.env.E2E_WEBKIT === "1";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    ...(withWebkit
      ? [
          {
            name: "webkit",
            use: { browserName: "webkit" as const },
            testMatch: ["e2e/login.spec.ts", "e2e/issue-flow-p0.spec.ts", "e2e/sprint-cycle.spec.ts"],
          },
        ]
      : []),
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:4000",
    trace: "retain-on-failure",
  },
});
