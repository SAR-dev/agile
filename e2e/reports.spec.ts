import { expect, test } from "playwright/test";
import { signIn } from "./helpers";

test("reports page renders every analytics section with filters and CSV export", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const context = await browser.newContext({ baseURL: url });
  try {
    await signIn(context, url);
    const page = await context.newPage();
    await page.goto("/w/demo/reports");

    await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Aging work in progress" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Cycle and lead time" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Throughput" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Created vs resolved" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Time in status" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Workload by assignee" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sprint commitment" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Estimate vs logged time" })).toBeVisible();
    await expect(page.getByRole("button", { name: "CSV" }).first()).toBeVisible();

    // Filters round-trip through the URL.
    await page.getByRole("combobox", { name: "Project", exact: true }).click();
    await page.getByRole("option", { name: /DEMO/ }).click();
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page).toHaveURL(/project=DEMO/);
    await expect(page.getByRole("heading", { name: "Throughput" })).toBeVisible();
  } finally {
    await context.close();
  }
});
