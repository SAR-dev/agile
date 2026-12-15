import { expect, test } from "playwright/test";
import { createSystemAdmin, signInAsAdmin } from "./helpers";

/** Instance image processing settings (phase 1: server-side policies). */
test.beforeEach(async ({ context, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `image-settings-${Date.now()}@example.test`;
  const secret = await createSystemAdmin(email);
  await signInAsAdmin(context, url, email, secret);
});

test("opens the image processing settings page with every context", async ({ page }) => {
  await page.goto("/admin/settings/images");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Image processing", level: 1 })).toBeVisible();
  for (const heading of [/Issues \(descriptions and attachments\)/, /^Comments$/, /^Wiki$/, /^Project icons$/]) {
    await expect(page.getByRole("heading", { name: heading, level: 2 })).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: "Test a policy", level: 2 })).toBeVisible();
});

test("saves a preset change and it survives a reload", async ({ page }) => {
  await page.goto("/admin/settings/images");
  await page.waitForLoadState("networkidle");

  const issueSection = page.locator("section", { has: page.getByRole("heading", { name: /Issues \(descriptions/ }) });
  await issueSection.getByLabel("Preset").click();
  await page.getByRole("option", { name: "Balanced" }).click();
  await page.getByRole("button", { name: "Save image settings" }).click();
  await expect(page.getByText("Image processing settings saved")).toBeVisible();

  await page.reload();
  await page.waitForLoadState("networkidle");
  const reloaded = page.locator("section", { has: page.getByRole("heading", { name: /Issues \(descriptions/ }) });
  await expect(reloaded.getByLabel("Preset")).toContainText("Balanced");
});

test("saves per-context upload limits and they survive a reload", async ({ page }) => {
  await page.goto("/admin/settings/images");
  await page.waitForLoadState("networkidle");

  const issueSection = page.locator("section", { has: page.getByRole("heading", { name: /Issues \(descriptions/ }) });
  await issueSection.getByLabel("Max file size (MB)").fill("5");
  await issueSection.getByLabel("Max files per target").fill("1");
  await page.getByRole("button", { name: "Save image settings" }).click();
  await expect(page.getByText("Image processing settings saved")).toBeVisible();

  await page.reload();
  await page.waitForLoadState("networkidle");
  const reloaded = page.locator("section", { has: page.getByRole("heading", { name: /Issues \(descriptions/ }) });
  await expect(reloaded.getByLabel("Max file size (MB)")).toHaveValue("5");
  await expect(reloaded.getByLabel("Max files per target")).toHaveValue("1");
});

test("virus scanning section saves admin toggles", async ({ page }) => {
  await page.goto("/admin/settings/images");
  await page.waitForLoadState("networkidle");

  const section = page.locator("section", { has: page.getByRole("heading", { name: "Virus scanning" }) });
  await expect(section).toBeVisible();
  await section.getByLabel("Scan uploads").click();
  await section.getByRole("button", { name: "Save virus scanning settings" }).click();
  await expect(page.getByText("Virus scanning settings saved")).toBeVisible();
});
