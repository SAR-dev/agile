import { expect, type Page, test } from "playwright/test";
import { addMember } from "../fixtures";
import { createProject, gotoReady, signIn, signInAs } from "../helpers";

const BASE = "http://localhost:4000";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? BASE);
});

async function archiveProject(page: Page, key: string) {
  await gotoReady(page, `/w/demo/p/${key}/settings`);
  await page.getByRole("tab", { name: "Danger zone" }).click();
  await page.getByRole("button", { name: "Archive project" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.getByText("Project archived")).toBeVisible();
}

test("LP1: an archived project can be restored with its tickets", async ({ page }) => {
  const key = await createProject(page);
  const summary = `Survives archive ${Date.now()}`;
  await gotoReady(page, `/w/demo/p/${key}/board`);
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Ticket/ }).click();
  const dialog = page.getByRole("dialog", { name: /New ticket in/ });
  await dialog.getByLabel("Summary").fill(summary);
  await dialog.getByRole("button", { name: "Create ticket" }).click();
  await expect(dialog).toBeHidden();

  await archiveProject(page, key);
  await gotoReady(page, `/w/demo/p/${key}/backlog`);
  await expect(page.getByText(summary)).toHaveCount(0);

  await gotoReady(page, `/w/demo/p/${key}/settings`);
  await page.getByRole("button", { name: "Restore project" }).click();
  await expect(page.getByText("Project restored")).toBeVisible();

  await gotoReady(page, `/w/demo/p/${key}/backlog`);
  await expect(page.getByText(summary)).toBeVisible();
  await gotoReady(page, `/w/demo/p/${key}/settings`);
  await expect(page.getByRole("tab", { name: "Danger zone" })).toBeVisible();
});

test("LP2: a plain member cannot restore an archived project", async ({ browser, page, baseURL }) => {
  const url = baseURL ?? BASE;
  const key = await createProject(page);
  await archiveProject(page, key);

  const email = `lifecycle-member-${Date.now()}@example.test`;
  await addMember(email, "Lifecycle Member", "demo");
  const context = await browser.newContext({ baseURL: url });
  try {
    await signInAs(context, url, email);
    const memberPage = await context.newPage();
    await gotoReady(memberPage, `/w/demo/p/${key}/settings`);
    await expect(
      memberPage
        .getByRole("heading", { name: /not found|404/i })
        .or(memberPage.getByText(/not found/i))
        .first(),
    ).toBeVisible();
    await expect(memberPage.getByRole("button", { name: "Restore project" })).toHaveCount(0);
  } finally {
    await context.close();
  }
});
