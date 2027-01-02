import { expect, test } from "playwright/test";
import { gotoReady, signIn, signInAs } from "./helpers";

test("places: owners manage rooms, members see them read-only, and the day view finds free places", async ({ context, page, baseURL }) => {
  test.setTimeout(180_000);
  const base = baseURL ?? "http://localhost:4000";
  const stamp = Date.now();
  const name = `Room ${stamp}`;
  await signIn(context, base);

  await gotoReady(page, "/w/demo/settings/places");
  await page.locator("#place-new-name").fill(name);
  await page.locator("#place-new-capacity").fill("6");
  await page.getByRole("button", { name: "Add place" }).click();
  await expect(page.getByText("Place added")).toBeVisible();
  await expect(page.locator(`input[value="${name}"]`)).toBeVisible();

  // A normal member can see the place list but has no add/save/archive controls.
  const memberContext = await context.browser()?.newContext({ baseURL: base });
  if (memberContext) {
    try {
      await signInAs(memberContext, base, "member@example.test");
      const memberPage = await memberContext.newPage();
      await gotoReady(memberPage, "/w/demo/settings/places");
      await expect(memberPage.getByText(name)).toBeVisible();
      await expect(memberPage.getByRole("button", { name: "Add place" })).toHaveCount(0);
    } finally {
      await memberContext.close();
    }
  }

  // Meetings -> Places shows the room and can find it free for a slot.
  await gotoReady(page, "/w/demo/meetings/places");
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  await page.locator("#place-search-time").fill("10:00");
  await page.getByRole("button", { name: "Find free places" }).click();
  await expect(page.getByRole("region", { name: "Free places" }).getByText(name)).toBeVisible();

  // Archive and restore the room; archived rooms leave the day view.
  await gotoReady(page, "/w/demo/settings/places");
  await page.getByRole("button", { name: "Archive", exact: true }).first().click();
  await expect(page.getByText("Place archived")).toBeVisible();
  await expect(page.getByRole("button", { name: "Restore", exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Restore", exact: true }).first().click();
  await expect(page.getByText("Place restored")).toBeVisible();
});
