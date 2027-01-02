import { expect, test } from "playwright/test";

/**
 * P1 showcase sections: the Gantt roadmap and the draw.io diagram demos.
 * Sections load lazily, so each test scrolls its section into view before asserting.
 */
async function openSection(page: import("playwright/test").Page, nav: string) {
  await page.goto("/showcase");
  await page.getByRole("heading", { name: "Component showcase" }).waitFor();
  const section = page.locator(`[data-showcase-section][data-showcase-nav="${nav}"]`);
  await section.scrollIntoViewIfNeeded();
  return section;
}

test("gantt: keyboard reschedule previews successors and can be cancelled", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const gantt = await openSection(page, "Gantt");
  const bar = gantt.locator('[data-gantt-bar="a1"]');
  await expect(bar).toBeVisible();
  const before = await bar.getAttribute("aria-valuetext");

  await bar.focus();
  await page.keyboard.press("Shift+ArrowRight");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("ENG-103 Payment retry flow");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(bar).toHaveAttribute("aria-valuetext", before ?? "");
});

test("gantt: zoom changes the header and the timeline scrolls inside its own container", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const gantt = await openSection(page, "Gantt");
  await gantt.getByRole("button", { name: "Quarter" }).click();
  await expect(gantt.locator("[data-gantt-header-cell]", { hasText: "Q1 2026" })).toBeVisible();
  // Quarter zoom fits the whole range at desktop width; Month zoom needs its own horizontal scroll.
  await gantt.getByRole("button", { name: "Month" }).click();
  const scroller = gantt.locator("[data-gantt-scroller]");
  const { scrollWidth, clientWidth } = await scroller.evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
  expect(scrollWidth).toBeGreaterThan(clientWidth);
  const page_ = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(page_).toBeLessThanOrEqual(0);
});

test("gantt: bar and arrow state gallery shows the violated dependency", async ({ page }) => {
  const gantt = await openSection(page, "Gantt");
  for (const state of ["default", "hover", "dragging", "resizing", "progress"]) {
    await expect(gantt.locator(`[data-gantt-sample="${state}"]`)).toBeVisible();
  }
  await expect(gantt.locator('[data-gantt-sample-arrow="violated"]')).toBeVisible();
  await expect(gantt.locator('[data-gantt-sample-arrow="normal"]')).toBeVisible();
});

test("diagram: editor frame shows a loading state, then the diagram, and fits a phone viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const diagrams = await openSection(page, "Diagrams");
  await expect(diagrams.locator('[data-diagram-error="unconfigured"]')).toBeVisible();
  await expect(diagrams.locator('[data-diagram-error="invalid"]')).toContainText("embed.diagrams.net");

  await diagrams.getByRole("button", { name: "Edit diagram" }).click();
  const dialog = page.locator('[data-slot="diagram-editor-frame"]');
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);

  await expect(dialog.getByText("Loading the diagram editor…")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Save diagram" })).toBeDisabled();
  await expect(dialog.getByRole("img", { name: /Checkout flow diagram/ })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Save diagram" })).toBeEnabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
});
