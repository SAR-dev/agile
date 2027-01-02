import { expect, test } from "playwright/test";
import { gotoReady, signIn } from "../helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("LM1: a restored meeting can be edited again", async ({ page }) => {
  test.setTimeout(240_000);
  await gotoReady(page, "/w/demo/meetings/new");
  const form = page.locator('[data-slot="meeting-form"]');
  await form.getByLabel("Title").fill(`Restore me ${Date.now()}`);
  await form.getByText("Organize").click();
  await form.getByLabel("Agenda space").selectOption("DOCS");
  await form.getByRole("button", { name: "Create meeting" }).click();
  await expect(page).toHaveURL(/\/meetings\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const meetingUrl = page.url();
  const path = new URL(meetingUrl).pathname;
  const more = page.getByRole("button", { name: "More actions" });
  const editItem = page.getByRole("menuitem", { name: "Edit meeting" });
  // "Edit meeting" lives in the header menu; open it to look, then close it.
  const expectEditable = async (editable: boolean) => {
    await more.click();
    await expect(editItem).toHaveCount(editable ? 1 : 0);
    await page.keyboard.press("Escape");
  };

  await more.click();
  await page.getByRole("menuitem", { name: "Archive meeting" }).click();
  await expectEditable(false);

  await more.click();
  await page.getByRole("menuitem", { name: "Restore meeting" }).click();
  await expectEditable(true);

  await page.reload();
  await expectEditable(true);
  await gotoReady(page, `${path}/edit`);
  await expect(page).toHaveURL(`${meetingUrl}/edit`);
});
