import { expect, test } from "playwright/test";
import { signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

test("D14: dashboard widgets and sprint reports render", async ({ page }) => {
  await page.goto("/w/demo/dashboard");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "My open issues" })).toBeVisible();
  // The seeded epic is assigned to the demo owner and still open.
  await expect(page.getByText("Demo launch")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sprint progress" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recent activity" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Saved views" })).toBeVisible();

  await page.goto("/w/demo/p/DEMO/sprints");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Velocity" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Cumulative flow/ })).toBeVisible();
});
