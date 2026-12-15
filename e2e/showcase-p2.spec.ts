import { expect, test } from "playwright/test";

/**
 * P2/P3 showcase sections (docs/roadmap.md): calendar, mermaid, git activity,
 * chat presets, meetings and AI search. Sections load lazily, so each test
 * scrolls its section into view before asserting.
 */
async function openSection(page: import("playwright/test").Page, nav: string) {
  await page.goto("/showcase");
  await page.getByRole("heading", { name: "Component showcase" }).waitFor();
  const section = page.locator(`[data-showcase-section][data-showcase-nav="${nav}"]`);
  await section.scrollIntoViewIfNeeded();
  return section;
}

test("calendar: +N more popover lists the hidden entries and filters apply", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const calendar = await openSection(page, "Calendar");
  await calendar.getByRole("button", { name: "1 more" }).click();
  const popover = page.locator("[data-slot='calendar-day-overflow-popover']");
  await expect(popover).toBeVisible();
  await expect(popover).toContainText("Update onboarding copy");
  await page.keyboard.press("Escape");

  await calendar.getByRole("button", { name: "In progress" }).click();
  await expect(calendar.getByRole("button", { name: "In progress" })).toHaveAttribute("aria-pressed", "true");
});

test("mermaid: valid source renders an svg, broken source shows the inline error, source is editable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const mermaid = await openSection(page, "Mermaid");
  await expect(mermaid.locator("[data-slot='mermaid-block'] img").first()).toBeVisible();
  await expect(mermaid.locator("[data-slot='mermaid-error']")).toBeVisible();
  await mermaid.getByRole("button", { name: "Edit source" }).first().click();
  await expect(mermaid.getByLabel("Diagram source")).toBeVisible();
});

test("meetings: one-click create flips the action item to its created issue", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const meetings = await openSection(page, "Meetings");
  await meetings.getByRole("button", { name: "Create issue" }).click();
  await expect(meetings.getByText("ENG-107")).toBeVisible();
  // One pre-created item plus the one just created.
  await expect(meetings.getByText("Created")).toHaveCount(2);
});

test("git activity, chat presets and AI search sections render their states", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const git = await openSection(page, "Dev activity");
  await expect(git.locator("[data-slot='git-integration-settings']")).toBeVisible();
  await expect(git.getByText("Checks failed").first()).toBeVisible();

  const chat = await openSection(page, "Chat presets");
  await chat.getByRole("button", { name: /Microsoft Teams/ }).click();
  await expect(chat.getByLabel("Incoming webhook URL")).toHaveValue(/outlook\.office\.com\/webhook\//);

  const semantic = await openSection(page, "AI search");
  await expect(semantic.locator("[data-slot='search-result-snippet'] mark").first()).toBeVisible();
  await semantic.getByRole("button", { name: "Remove login" }).click();
  await expect(semantic.getByRole("button", { name: "Remove login" })).toBeHidden();
  await expect(semantic.getByText("AI provider not configured")).toBeVisible();
});
