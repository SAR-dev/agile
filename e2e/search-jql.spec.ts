import { expect, test } from "playwright/test";
import { signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("D13: JQL-lite filters work on the search page", async ({ page }) => {
  // Seeded DEMO project has one epic ("Demo launch"); type:epic narrows to it.
  await page.goto("/w/demo/search?q=type%3Aepic");
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Demo launch")).toBeVisible();
  await expect(page.getByText("Set up the demo workspace")).toHaveCount(0);

  // Unknown keys fall back to full text instead of erroring.
  await page.goto("/w/demo/search?q=demo%20launch");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("link", { name: /Demo launch/ })).toBeVisible();
});
