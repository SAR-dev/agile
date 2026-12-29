import { expect, type Page, test } from "playwright/test";
import { SEED_IDS } from "../../db/seed-ids";
import { addMember } from "../fixtures";
import { setWikiAccess, signIn, signInAs } from "../helpers";

const PAGE_ID = SEED_IDS.page;
const PAGE_URL = `/w/demo/wiki/DOCS/${PAGE_ID}`;

async function publishNewPage(page: Page, marker: string): Promise<void> {
  await page.locator(".ProseMirror").click();
  await page.keyboard.type(` ${marker}`);
  await page.getByRole("button", { name: "Publish" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ state: "visible" });
  await dialog.getByRole("button", { name: "Publish" }).click();
  await expect(page).not.toHaveURL(/\/edit$/, { timeout: 15_000 });
}

test("G1: an owner creates a space and page, then publishes an edit", async ({ context, page, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
  const key = `T${Math.floor(10000 + Math.random() * 89999)}`;
  const marker = `wiki lifecycle ${Date.now()}`;

  await page.goto("/w/demo/wiki");
  await page.getByRole("button", { name: "Create space" }).click();
  const dialog = page.getByRole("dialog", { name: "Create space" });
  await dialog.getByLabel("Name").fill("Lifecycle Space");
  await dialog.getByLabel("Key").fill(key);
  await dialog.getByRole("button", { name: "Create space" }).click();
  await expect(page.getByText(`Space ${key} created`)).toBeVisible();

  // Spaces are listed in a table now: the space name itself is the link into it.
  // Earlier runs leave their own spaces behind, so pick the row with this key.
  await page.locator("tr").filter({ hasText: key }).getByRole("link", { name: "Lifecycle Space" }).click();
  await page.getByRole("button", { name: "Create page" }).first().click();
  const pageDialog = page.getByRole("dialog", { name: "Create a page" });
  await pageDialog.getByLabel("Name").fill("Lifecycle page");
  await pageDialog.getByRole("button", { name: "Create page" }).click();
  await expect(page).toHaveURL(/\/edit$/);

  await publishNewPage(page, marker);
  await expect(page.getByText(marker)).toBeVisible();
  await page.reload();
  await expect(page.getByText(marker)).toBeVisible();
});

test("G2: a stale editor gets a conflict banner and can overwrite", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const url = baseURL ?? "http://localhost:4000";
  const first = await browser.newContext({ baseURL: url });
  const second = await browser.newContext({ baseURL: url });
  try {
    await signIn(first, url);
    await signIn(second, url);
    const pageA = await first.newPage();
    const pageB = await second.newPage();
    const markerA = `conflict A ${Date.now()}`;
    const markerB = `conflict B ${Date.now()}`;

    // Both editors load version V; after A publishes V+1, B's publish is stale.
    // Wait for the editor surface, not networkidle: the shell keeps an SSE stream open.
    await pageB.goto(`${PAGE_URL}/edit`);
    await pageB.locator(".ProseMirror").waitFor();
    await pageA.goto(`${PAGE_URL}/edit`);
    await pageA.locator(".ProseMirror").waitFor();
    await publishNewPage(pageA, markerA);
    await pageB.locator(".ProseMirror").click();
    await pageB.keyboard.type(` ${markerB}`);
    await pageB.getByRole("button", { name: "Publish" }).first().click();
    await pageB.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
    await expect(pageB.locator('[data-slot="conflict-banner"]')).toContainText("This page was updated elsewhere");
    await pageB.getByRole("button", { name: "Overwrite" }).click();
    await expect(pageB.getByText(markerB)).toBeVisible();
  } finally {
    await first.close();
    await second.close();
  }
});

test("G3: version history shows a diff and can restore an older version", async ({ context, page, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
  await page.goto(`${PAGE_URL}/history`);
  await expect(page.getByRole("heading", { name: "Version history" })).toBeVisible();
  await expect(page.locator('[data-slot="version-list"]')).toBeVisible();
  await expect(page.locator('[data-slot="diff-viewer"]')).toContainText("→");
  await page.getByRole("button", { name: /^Restore Version 1$/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Restore", exact: true }).click();
  await expect(page.getByText(/Restored as v\d+/)).toBeVisible();
  await page.goto(PAGE_URL);
  await expect(page.getByText("Welcome to the demo wiki.")).toBeVisible();
});

test("G4: space access is enforced on edit, history and search results", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `wiki-access-${Date.now()}@example.test`;
  await addMember(email, "Wiki Access User", "demo", "member");

  const context = await browser.newContext({ baseURL: url });
  try {
    await signInAs(context, url, email);
    const page = await context.newPage();

    await setWikiAccess(email, "view");
    await page.goto(PAGE_URL);
    await expect(page.getByText("Welcome to the demo wiki.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Edit", exact: true })).toHaveCount(0);
    await page.goto(`${PAGE_URL}/history`);
    await expect(page.getByRole("heading", { name: "Version history" })).toBeVisible();

    await setWikiAccess(email, "edit");
    await page.goto(PAGE_URL);
    await expect(page.getByRole("link", { name: "Edit", exact: true })).toBeVisible();

    await setWikiAccess(email, "none");
    await page.goto(PAGE_URL);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await page.goto(`${PAGE_URL}/history`);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await page.goto("/w/demo/search?q=%22Welcome%20to%20the%20demo%20wiki%22");
    await expect(page.getByText("Welcome to the demo wiki.")).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("G4: a space admin changes a member's access from Space settings", async ({ context, page, baseURL }) => {
  const suffix = String(Date.now());
  const email = `settings-access-${suffix}@example.test`;
  const name = `Settings ${suffix}`;
  await addMember(email, name, "demo", "member");
  await setWikiAccess(email, "view");
  await signIn(context, baseURL ?? "http://localhost:4000");
  await page.goto("/w/demo/wiki/DOCS/settings");
  const combobox = page.getByRole("combobox", { name: `Access for ${name}` });
  await combobox.click();
  await page.getByRole("option", { name: "Can edit" }).click();
  await expect(page.getByText("Access updated")).toBeVisible();
});
