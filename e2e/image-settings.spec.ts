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
  for (const heading of [/Tickets \(descriptions and attachments\)/, /^Comments$/, /^Wiki$/, /^Project icons$/]) {
    await expect(page.getByRole("heading", { name: heading, level: 2 })).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: "Test a policy", level: 2 })).toBeVisible();
});

test("saves a preset change and it survives a reload", async ({ page }) => {
  await page.goto("/admin/settings/images");
  await page.waitForLoadState("networkidle");

  const ticketSection = page.locator("section", { has: page.getByRole("heading", { name: /Tickets \(descriptions/ }) });
  await ticketSection.getByLabel("Preset").click();
  await page.getByRole("option", { name: "Balanced" }).click();
  await page.getByRole("button", { name: "Save image settings" }).click();
  await expect(page.getByText("Image processing settings saved")).toBeVisible();

  await page.reload();
  await page.waitForLoadState("networkidle");
  const reloaded = page.locator("section", { has: page.getByRole("heading", { name: /Tickets \(descriptions/ }) });
  await expect(reloaded.getByLabel("Preset")).toContainText("Balanced");
});

test("saves per-context upload limits and they survive a reload", async ({ page }) => {
  await page.goto("/admin/settings/images");
  await page.waitForLoadState("networkidle");

  const ticketSection = page.locator("section", { has: page.getByRole("heading", { name: /Tickets \(descriptions/ }) });
  const previousSize = await ticketSection.getByLabel("Images (MB)").inputValue();
  const previousFiles = await ticketSection.getByLabel("Max files per target").inputValue();
  await ticketSection.getByLabel("Images (MB)").fill("5");
  await ticketSection.getByLabel("Max files per target").fill("1");
  await page.getByRole("button", { name: "Save image settings" }).click();
  await expect(page.getByText("Image processing settings saved")).toBeVisible();

  await page.reload();
  await page.waitForLoadState("networkidle");
  const reloaded = page.locator("section", { has: page.getByRole("heading", { name: /Tickets \(descriptions/ }) });
  await expect(reloaded.getByLabel("Images (MB)")).toHaveValue("5");
  await expect(reloaded.getByLabel("Max files per target")).toHaveValue("1");

  // Shared database: later upload specs must see the limits this test found.
  await reloaded.getByLabel("Images (MB)").fill(previousSize);
  await reloaded.getByLabel("Max files per target").fill(previousFiles);
  await page.getByRole("button", { name: "Save image settings" }).click();
  await expect(page.getByText("Image processing settings saved")).toBeVisible();
});

test("virus scanning section saves admin toggles", async ({ page }) => {
  await page.goto("/admin/settings/virus-scan");
  await page.waitForLoadState("networkidle");

  const section = page.locator("section", { has: page.getByRole("heading", { name: "Scan settings" }) });
  await expect(section).toBeVisible();
  const toggle = section.getByLabel("Scan uploads");
  // With scanning off in the server environment the controls are disabled by
  // design (see the note on the page); there is nothing to save then.
  if (await toggle.isDisabled()) {
    await expect(section.getByText(/disabled by the server environment/)).toBeVisible();
    return;
  }
  const wasEnabled = (await toggle.getAttribute("aria-checked")) === "true";
  await toggle.click();
  await section.getByRole("button", { name: "Save virus scanning settings" }).click();
  await expect(page.getByText("Virus scanning settings saved")).toBeVisible();

  // Every e2e spec shares this database, and the upload specs run after this
  // one: leave scanning exactly as it was found or their uploads get refused
  // (there is no ClamAV service in the e2e job).
  if (!wasEnabled) {
    await page.reload();
    await page.waitForLoadState("networkidle");
    const reloadedSection = page.locator("section", { has: page.getByRole("heading", { name: "Scan settings" }) });
    const reloadedToggle = reloadedSection.getByLabel("Scan uploads");
    await expect(reloadedToggle).toHaveAttribute("aria-checked", "true");
    await reloadedToggle.click();
    await reloadedSection.getByRole("button", { name: "Save virus scanning settings" }).click();
    await expect(page.getByText("Virus scanning settings saved")).toBeVisible();
  }
});
