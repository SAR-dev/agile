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
    // One report at a time: the sidebar picks it and the heading proves it rendered.
    const aside = page.locator("aside");
    for (const [entry, heading] of [
      ["Aging WIP", "Aging work in progress"],
      ["Cycle and lead time", "Cycle and lead time"],
      ["Throughput", "Throughput"],
      ["Created vs resolved", "Created vs resolved"],
      ["Time in status", "Time in status"],
      ["Workload", "Workload by assignee"],
      ["Sprint commitment", "Sprint commitment"],
      ["Estimate accuracy", "Estimate vs logged time"],
    ] as const) {
      await aside.getByRole("link", { name: entry }).click();
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    }
    await expect(page.getByRole("button", { name: "CSV" }).first()).toBeVisible();

    // Filters round-trip through the URL and keep the selected report; they live
    // behind one Filters sheet now.
    await aside.getByRole("link", { name: "Throughput" }).click();
    await page.getByRole("button", { name: "Filters" }).click();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    await sheet.locator("#report-project").click();
    await page.getByRole("option", { name: /DEMO/ }).click();
    await sheet.getByRole("button", { name: "Apply" }).click();
    await expect(page).toHaveURL(/project=DEMO/);
    await expect(page).toHaveURL(/view=throughput/);
    await expect(page.getByRole("heading", { name: "Throughput" })).toBeVisible();
  } finally {
    await context.close();
  }
});
