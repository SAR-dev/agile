import { expect, test } from "playwright/test";

/** The Button playground changes the preview live and Reset restores the defaults. Overflow is covered by showcase-overflow.spec.ts, which scans every showcase section. */
test("button playground: controls update the preview and Reset restores it", async ({ page }) => {
  await page.goto("/showcase");
  const section = page.locator("section", { has: page.getByRole("heading", { name: "Button playground" }) });
  await section.waitFor();
  const preview = section.getByRole("region", { name: "Preview" });
  const button = preview.getByRole("button", { name: "Create issue" });
  await expect(button).toBeEnabled();
  await expect(button).toHaveClass(/h-8/);

  await section.getByRole("radio", { name: "sm", exact: true }).click();
  await expect(button).toHaveClass(/h-7/);

  await section.getByRole("switch", { name: "disabled" }).click();
  await expect(button).toBeDisabled();

  await section.getByLabel("children").fill("Ship it");
  await expect(preview.getByRole("button", { name: "Ship it" })).toBeVisible();

  await section.getByRole("combobox", { name: "variant" }).click();
  await page.getByRole("option", { name: "destructive" }).click();
  await expect(preview.getByRole("button", { name: "Ship it" })).toHaveClass(/bg-destructive/);

  await section.getByRole("button", { name: "Reset" }).click();
  const restored = preview.getByRole("button", { name: "Create issue" });
  await expect(restored).toBeEnabled();
  await expect(restored).toHaveClass(/h-8/);
  await expect(restored).toHaveClass(/bg-primary/);
});

test("foundations playgrounds are all on the page and Reset works on a toggle", async ({ page }) => {
  await page.goto("/showcase");
  await page.getByRole("heading", { name: "Button playground" }).waitFor();
  for (const name of [
    "Input playground",
    "Textarea playground",
    "Switch playground",
    "Checkbox playground",
    "Lozenge playground",
    "Status lozenge playground",
    "Priority icon playground",
    "Type dot playground",
    "Avatar playground",
    "Progress playground",
    "Spinner playground",
    "Skeleton playground",
    "Empty state playground",
    "Alert playground",
  ]) {
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  }

  const section = page.locator("section", { has: page.getByRole("heading", { name: "Input playground" }) });
  const field = section.getByRole("textbox", { name: "Sample input" });
  await section.getByRole("switch", { name: "disabled" }).click();
  await expect(field).toBeDisabled();
  await section.getByRole("button", { name: "Reset" }).click();
  await expect(field).toBeEnabled();
});

test("composite playgrounds are all on the page and their controls drive the preview", async ({ page }) => {
  await page.goto("/showcase");
  await page.getByRole("heading", { name: "Button playground" }).waitFor();
  for (const name of [
    "Stat tile playground",
    "Stepper playground",
    "Pagination playground",
    "Setup checklist playground",
    "Issue card playground",
    "Dialog playground",
    "Sheet playground",
    "Popover playground",
    "Select playground",
  ]) {
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  }

  const stat = page.locator("section", { has: page.getByRole("heading", { name: "Stat tile playground" }) });
  await stat.getByLabel("value").fill("99");
  await expect(stat.getByRole("region", { name: "Preview" }).getByText("99")).toBeVisible();

  const paging = page.locator("section", { has: page.getByRole("heading", { name: "Pagination playground" }) });
  await expect(paging.getByText("Page 1 of 5")).toBeVisible();
  await paging.getByRole("button", { name: "Next page" }).click();
  await expect(paging.getByText("Page 2 of 5")).toBeVisible();
});

test("dialog playground: the open switch opens the dialog and closing it flips the switch back", async ({ page }) => {
  await page.goto("/showcase");
  const section = page.locator("section", { has: page.getByRole("heading", { name: "Dialog playground" }) });
  await section.waitFor();
  const open = section.getByRole("switch", { name: "open" });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Archive project?" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(open).toHaveAttribute("aria-checked", "false");
});

test("popover playground: the open switch can close the popover it opened", async ({ page }) => {
  await page.goto("/showcase");
  const section = page.locator("section", { has: page.getByRole("heading", { name: "Popover playground" }) });
  await section.waitFor();
  const open = section.getByRole("switch", { name: "open" });
  await open.click();
  await expect(page.getByText("Pick a sprint to move this issue into.")).toBeVisible();
  await open.click();
  await expect(page.getByText("Pick a sprint to move this issue into.")).toBeHidden();
  await expect(open).toHaveAttribute("aria-checked", "false");
});
