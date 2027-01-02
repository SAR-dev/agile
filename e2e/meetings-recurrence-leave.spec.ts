import { Client } from "pg";
import { expect, test } from "playwright/test";
import { TEST_DATABASE_URL } from "./db-guard";
import { gotoReady, signIn } from "./helpers";

/** Leave persists across runs, so clear the seeded owner's existing rows first. */
async function clearOwnerLeave(): Promise<void> {
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    await client.query("DELETE FROM member_leave WHERE user_id = (SELECT id FROM users WHERE email = 'owner@example.test')");
  } finally {
    await client.end();
  }
}

test("meetings: a weekly repeating series and the viewer's leave survive reload", async ({ context, page, baseURL }) => {
  test.setTimeout(180_000);
  const stamp = Date.now();
  const title = `Weekly series ${stamp}`;
  await clearOwnerLeave();
  await signIn(context, baseURL ?? "http://localhost:4000");

  await gotoReady(page, "/w/demo/meetings/new");
  const form = page.locator('[data-slot="meeting-form"]');
  await form.getByLabel("Title").fill(title);
  await form.getByLabel("Repeat").selectOption("weekly");
  await form.getByLabel("Ends").selectOption("count");
  await form.getByLabel("Number of meetings").fill("3");
  await form.getByRole("button", { name: "Create meeting" }).click();
  await expect(page).toHaveURL(/\/w\/demo\/meetings\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await expect(page.getByText(title).first()).toBeVisible();

  await gotoReady(page, "/w/demo/meetings");
  await expect(page.getByText(title).first()).toBeVisible();

  // Add leave for the viewer on the People page; it stays after reload.
  await gotoReady(page, "/w/demo/meetings/people");
  const leave = page.getByRole("region", { name: "My leave" });
  const from = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
  const to = new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10);
  await leave.locator("#leave-start").fill(from);
  await leave.locator("#leave-end").fill(to);
  await leave.getByRole("button", { name: "Add leave" }).click();
  await expect(leave.locator("li")).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole("region", { name: "My leave" }).locator("li")).toHaveCount(1);
});
