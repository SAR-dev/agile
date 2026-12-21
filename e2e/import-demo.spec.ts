import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "playwright/test";
import { createSingleOwnerWorkspace, importRefEntity } from "./fixtures";
import { signInAs } from "./helpers";

/**
 * Imports the demo Jira CSV and Confluence HTML export through the CLI into a
 * throwaway workspace, then browses the result. Data comes from the committed
 * demo fixtures, never from a real Atlassian site.
 */
const FIXTURES = path.resolve("tests/import/fixtures/demo/small");
const OWNER = "owner@example.test";
const slug = `import-demo-${Date.now()}`;

/**
 * The CLI is driven from its esbuild bundle (`pnpm import:build`), not through
 * `tsx`: the runner loads modules under `--conditions=react-server`, where
 * `react` resolves to the server build and `use-intl`'s `createContext` call
 * throws. The bundle resolves React at build time, so it runs anywhere. Rebuild
 * it when the source is newer than the bundle.
 */
function importCli(): string {
  const bundle = path.resolve("import.js");
  const source = path.resolve("lib/import/cli.ts");
  if (!existsSync(bundle) || statSync(bundle).mtimeMs < statSync(source).mtimeMs) {
    execFileSync("pnpm", ["import:build"], { encoding: "utf8" });
  }
  return bundle;
}

function runImport(args: string[]): string {
  return execFileSync("node", [importCli(), ...args], {
    env: {
      ...process.env,
      DATABASE_URL: process.env.DATABASE_URL ?? "postgres://postgres:dev@localhost:55432/app",
    },
    encoding: "utf8",
  });
}

test.beforeAll(async () => {
  await createSingleOwnerWorkspace(slug, OWNER);
  const reportDir = mkdtempSync(path.join(tmpdir(), "import-report-"));
  const jira = runImport(["--source", "jira", "--input", FIXTURES, "--workspace", slug, "--user", OWNER, "--report-dir", reportDir]);
  expect(jira).toContain("Created");
  const confluence = runImport([
    "--source",
    "confluence",
    "--input",
    FIXTURES,
    "--workspace",
    slug,
    "--space-key",
    "DOCS",
    "--user",
    OWNER,
    "--report-dir",
    reportDir,
  ]);
  expect(confluence).toContain("Created");
});

test.beforeEach(async ({ context, baseURL }) => {
  await signInAs(context, baseURL ?? "http://localhost:4000", OWNER);
});

test("@import the imported project is browsable on the board and list", async ({ page }) => {
  await page.goto(`/w/${slug}/p/ENG/board`);
  await page.waitForLoadState("networkidle");
  await expect(page.locator('[data-slot="board-column"]').first()).toBeVisible();
  await expect(page.locator('[data-slot="issue-card"]').first()).toBeVisible();

  await page.goto(`/w/${slug}/p/ENG/issues`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("table")).toContainText("ENG-");
  await expect(page.getByText(/migrate demo data/).first()).toBeVisible();
});

test("@import an imported issue shows its fields and safe description", async ({ page }) => {
  await page.goto(`/w/${slug}/issues/ENG-1`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Epic 1");
  await expect(page.getByRole("button", { name: /^Status:/ }).first()).toBeVisible();
});

test("@import the imported wiki tree and pages render", async ({ page }) => {
  await page.goto(`/w/${slug}/wiki/DOCS`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("navigation", { name: "Pages" })).toContainText("Home");
  await page.goto(`/w/${slug}/wiki/DOCS`);
  await page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name: "Home", exact: true }).first().click();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Home");
});

test("@import imported content is searchable", async ({ page }) => {
  await page.goto(`/w/${slug}/search?q=${encodeURIComponent("Demo page")}`);
  await expect(page.getByLabel("Search query")).toHaveValue("Demo page");
  await expect(page.getByText(/Demo page/).first()).toBeVisible();
});

test("@import hostile imported content is inert", async ({ page }) => {
  const dialogs: string[] = [];
  page.on("dialog", async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });
  // The hostile demo page is source page 250; resolve its imported id.
  const hostilePageId = await importRefEntity("confluence", "page:250");
  expect(hostilePageId).toBeTruthy();
  await page.goto(`/w/${slug}/wiki/DOCS/${hostilePageId}`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(/Hostile/).first()).toBeVisible();
  expect(dialogs).toEqual([]);
});

test("@import another workspace cannot open the imported issue", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const outsider = `import-outsider-${Date.now()}@example.test`;
  const { createForeignMember } = await import("./helpers");
  await createForeignMember(outsider);
  const context = await browser.newContext({ baseURL: url });
  try {
    await signInAs(context, url, outsider);
    const page = await context.newPage();
    await page.goto(`/w/${slug}/issues/ENG-1`);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  } finally {
    await context.close();
  }
});
