import { defineConfig } from "playwright/test";

// lib modules carry `import "server-only"` guards, whose package resolves
// to a throwing entry unless the react-server condition is active. The
// `e2e` npm script sets --conditions=react-server (workers inherit the
// flag), so e2e helpers can import lib/auth/* under Playwright's loader
// exactly as they do under Next/vitest. Prefer `pnpm e2e` over invoking
// the playwright binary directly.

/**
 * End-to-end tests run against a production build served on localhost:4000
 * (`pnpm build` then `pnpm exec next start -p 4000`; never `next dev`, which
 * compiles routes on demand and makes the suite many times slower) and
 * Mailpit on 11125 (override with MAILPIT_URL), with a seeded database.
 * The suite is local-only: it is not part of the CI workflow.
 * e2e/demo-mode.spec.ts has two halves: "off" runs by default; start the app with DEMO_MODE=1 and set
 * E2E_DEMO_MODE=1 to run the "on" half instead.
 * The specs were written against the base seed profile: seed a fresh database with `pnpm seed:base`
 * (the global setup refuses a database that has a demo-profile project).
 * Set E2E_WEBKIT=1 to also run the three cross-browser smoke specs in WebKit.
 * WebKit rejects the Secure __Host-session cookie on plain http://localhost,
 * so WebKit runs need an HTTPS base URL (Chromium by default, Firefox with E2E_FIREFOX=1, WebKit with E2E_WEBKIT=1).
 */
const withWebkit = process.env.E2E_WEBKIT === "1";
const withFirefox = process.env.E2E_FIREFOX === "1";
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:4000";
const baseHost = new URL(baseURL).hostname;

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [["list"], ["json", { outputFile: "test-results/playwright.json" }]],
  globalSetup: "./e2e/global-setup.ts",
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    ...(withWebkit
      ? [
          {
            name: "webkit",
            use: { browserName: "webkit" as const },
            testMatch: ["e2e/login.spec.ts", "e2e/lifecycle/ticket.spec.ts", "e2e/lifecycle/sprint.spec.ts"],
          },
        ]
      : []),
    // Nightly/weekly CI job only (E2E_FIREFOX=1): full-suite second-engine
    // coverage without slowing every commit to two browser runs.
    ...(withFirefox ? [{ name: "firefox", use: { browserName: "firefox" as const } }] : []),
  ],
  use: {
    baseURL,
    trace: "retain-on-failure",
    // Existing specs select English text; pin the browser and the app language.
    locale: "en-US",
    storageState: {
      cookies: [
        {
          name: "NEXT_LOCALE",
          value: "en",
          domain: baseHost,
          path: "/",
          expires: -1,
          httpOnly: false,
          secure: baseURL.startsWith("https"),
          sameSite: "Lax",
        },
      ],
      origins: [],
    },
  },
});
