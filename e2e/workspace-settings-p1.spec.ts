import { expect, type Page, test } from "playwright/test";
import { clearSavedFilters, createSingleOwnerWorkspace } from "./fixtures";
import { createTicketWithKeyboard, newProjectKey, signIn } from "./helpers";

const OWNER = "owner@example.test";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
});

async function createProject(page: Page, name: string, key: string): Promise<void> {
  await page.goto("/w/demo/projects");
  await page.getByRole("button", { name: "Create project" }).click();
  const dialog = page.getByRole("dialog", { name: "Create project" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Key").fill(key);
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Project created")).toBeVisible();
}

test("D4: an owner renames a workspace and the shell reflects it", async ({ page }) => {
  const slug = `rename-${Date.now()}`;
  await createSingleOwnerWorkspace(slug, OWNER);
  const renamed = `Renamed Workspace ${Date.now()}`;

  await page.goto(`/w/${slug}/settings`);
  await page.getByLabel("Workspace name").fill(renamed);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Workspace settings saved")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Workspace name")).toHaveValue(renamed);
  await page.goto(`/w/${slug}`);
  // The top bar names the workspace and links to its home.
  await expect(page.getByRole("banner").locator(`a[href="/w/${slug}"]`)).toHaveText(renamed);
});

test("D5: project key rules are enforced, and a project can be edited and archived", async ({ page }) => {
  const key = newProjectKey("P");
  const name = `P${Date.now().toString(36).slice(-8)}`;
  await createProject(page, name, key);

  // The client uppercases the key; a leading digit is still rejected by the schema.
  await page.goto("/w/demo/projects");
  await page.getByRole("button", { name: "Create project" }).click();
  const dialog = page.getByRole("dialog", { name: "Create project" });
  await dialog.getByLabel("Name").fill("Bad key");
  await dialog.getByLabel("Key").fill("1BAD");
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText(/Invalid input|Invalid project key/i).first()).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await page.goto(`/w/demo/p/${key}/settings`);
  const renamed = `${name}X`;
  await page.locator("#project-name").fill(renamed);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Project settings saved")).toBeVisible();
  await page.reload();
  await expect(page.locator("#project-name")).toHaveValue(renamed);

  await page.getByRole("link", { name: "Danger zone" }).click();
  await page.getByRole("button", { name: "Archive project" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.getByText("Project archived")).toBeVisible();
});

test("D6: labels can be created, renamed and deleted, and deletion removes them from tickets", async ({ page }) => {
  const label = `label-${Date.now()}`;
  const renamed = `${label}-renamed`;
  const key = await createTicketWithKeyboard(page, `Labelled ${Date.now()}`);

  await page.goto("/w/demo/p/DEMO/settings?tab=labels");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("dialog").getByLabel("New label name").fill(label);
  await page.getByRole("dialog").getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText(`Label "${label}" added`)).toBeVisible();

  await page.getByRole("textbox", { name: `Rename ${label}` }).fill(renamed);
  await page
    .getByRole("listitem")
    .filter({ has: page.getByRole("textbox", { name: `Rename ${label}` }) })
    .getByRole("button", { name: "Rename", exact: true })
    .click();
  await expect(page.getByText("Label renamed")).toBeVisible();

  await page.goto(`/w/demo/tickets/${key}`);
  await page.getByRole("button", { name: /^Labels:/ }).click();
  await page.getByRole("button", { name: renamed, exact: true }).click();
  // The trigger's accessible name lists ids; the visible lozenge shows the label name.
  await expect(page.getByRole("button", { name: /^Labels:/ })).toContainText(renamed);

  await page.goto("/w/demo/p/DEMO/settings?tab=labels");
  await page.getByRole("button", { name: `Delete ${renamed}` }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete label" }).click();
  await expect(page.getByText("Label deleted")).toBeVisible();
  await page.goto(`/w/demo/tickets/${key}`);
  await expect(page.getByRole("button", { name: /^Labels:/ })).not.toContainText(renamed);
});

test("D7: the storage page reflects an uploaded attachment", async ({ page }) => {
  const key = await createTicketWithKeyboard(page, `Storage ${Date.now()}`);
  await page.goto(`/w/demo/tickets/${key}`);
  await page.waitForLoadState("networkidle");
  const filename = `storage-${Date.now()}.txt`;
  // The first file input on the page belongs to the description editor; the
  // attachment dropzone is behind the Attachments section's own add button.
  await page.getByRole("button", { name: "Add attachment" }).first().click();
  await page.locator('[data-slot="attachment-dropzone"] input[type="file"]').setInputFiles({
    name: filename,
    mimeType: "text/plain",
    buffer: Buffer.from("storage page check"),
  });
  await expect(page.getByText("Uploaded").first()).toBeVisible();

  await page.goto("/w/demo/settings/storage");
  await expect(page.getByRole("heading", { name: "Storage", level: 1 })).toBeVisible();
  await expect(page.getByText("Total storage used")).toBeVisible();
  await expect(page.getByText("Manage attachments")).toBeVisible();
  await expect(page.getByRole("table").getByText(filename)).toBeVisible();
});

test("F7: list sorting, grouping, columns, chips and a saved filter", async ({ page }) => {
  // Earlier runs each leave a "Saved <timestamp>" behind; a long menu pushes the
  // save action off the screen, so start from an empty one.
  await clearSavedFilters();
  await page.goto("/w/demo/p/DEMO/tickets");
  await page.waitForLoadState("networkidle");

  await page.getByRole("button", { name: /^Sort: Updated/ }).click();
  await page.getByRole("menuitem", { name: "Priority", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sort: Priority" })).toBeVisible();

  await page.getByRole("button", { name: /^Group: None/ }).click();
  await page.getByRole("menuitem", { name: "Status", exact: true }).click();
  await expect(page.getByText("To do", { exact: false }).first()).toBeVisible();

  await page.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Updated" }).click();
  await expect(page.getByRole("columnheader", { name: "Updated" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByRole("button", { name: "Bugs", exact: true }).click();
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByRole("button", { name: "Remove filter: Bugs", exact: true })).toBeVisible();

  const savedName = `Saved ${Date.now()}`;
  await page.getByRole("button", { name: "Saved" }).click();
  await page.getByRole("menuitem", { name: "Save current filter…" }).click();
  await page.getByLabel("Filter name").fill(savedName);
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();

  await page.reload();
  await page.getByRole("button", { name: "Saved" }).click();
  await page.getByRole("button", { name: savedName }).click();
  await expect(page.getByRole("button", { name: "Remove filter: Bugs", exact: true })).toBeVisible({ timeout: 15_000 });
});

test("F8: multi-select bulk changes status and assignee", async ({ page }) => {
  const one = await createTicketWithKeyboard(page, `Bulk one ${Date.now()}`);
  const two = await createTicketWithKeyboard(page, `Bulk two ${Date.now()}`);
  await page.goto("/w/demo/p/DEMO/tickets");
  await page.waitForLoadState("networkidle");

  await page.getByRole("checkbox", { name: `Select ${one}` }).check();
  await page.getByRole("checkbox", { name: `Select ${two}` }).check();
  const bar = page.locator('[data-slot="bulk-action-bar"]');
  await expect(bar).toContainText("2 selected");

  await bar.getByRole("button", { name: "Status" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
  // A5: results are reported per item in the bar, not as a single toast.
  await expect(page.getByRole("row").filter({ hasText: one }).getByText("Done")).toBeVisible({ timeout: 15_000 });

  await page.getByRole("checkbox", { name: `Select ${one}` }).check();
  await bar.getByRole("button", { name: "Assign" }).click();
  const assigneeDialog = page.getByRole("dialog");
  await assigneeDialog.getByLabel("Search people").fill("Demo Member");
  await assigneeDialog.getByRole("button", { name: "Demo Member" }).click();
  // Wait for the bulk action to finish before navigating away, or the pending
  // request is aborted and the assignee stays Unassigned.
  await expect(assigneeDialog).toBeHidden();
  await page.goto(`/w/demo/tickets/${one}`);
  await expect(page.getByRole("button", { name: /^Assignee: Demo Member/ })).toBeVisible();
});

test("D9: owners manage workspace statuses and a new status adds a board column", async ({ page }) => {
  const stamp = Date.now();
  const name = `Review ${stamp}`;

  await page.goto("/w/demo/settings/statuses");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Add status" }).first().click();
  const statusDialog = page.getByRole("dialog", { name: "Add status" });
  await statusDialog.locator("#new-status-name").fill(name);
  await statusDialog.locator("#new-status-category").click();
  await page.getByRole("option", { name: "In progress" }).click();
  await statusDialog.getByRole("button", { name: "Add status" }).click();
  await expect(page.getByText(name).first()).toBeVisible({ timeout: 10_000 });

  // The board gains a fourth column for the new status.
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  await expect(page.locator('[data-slot="board-column"]').filter({ hasText: name })).toBeVisible();

  // Archiving the unused status removes the column again.
  await page.goto("/w/demo/settings/statuses");
  await page.waitForLoadState("networkidle");
  const row = page.getByRole("row").filter({ hasText: name });
  await row.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByText("Status archived")).toBeVisible();
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  await expect(page.locator('[data-slot="board-column"]').filter({ hasText: name })).toHaveCount(0);
});

test("D10: owners manage workspace ticket types", async ({ page }) => {
  const stamp = Date.now();
  const name = `Spike ${stamp}`;

  await page.goto("/w/demo/settings/types");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Add type" }).first().click();
  const typeDialog = page.getByRole("dialog", { name: "Add type" });
  await typeDialog.locator("#new-type-name").fill(name);
  await typeDialog.getByRole("button", { name: "Add type" }).click();
  await expect(page.getByText("Ticket type created")).toBeVisible();
  await page.waitForLoadState("networkidle");

  // The new type can be archived again from its row (the name lives in an input,
  // the type dot carries it as its accessible name).
  const row = page.getByRole("row").filter({ has: page.getByRole("img", { name }) });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByText("Ticket type archived")).toBeVisible();
});

test("D11: a project custom field can be set at creation and edited on the ticket", async ({ page }) => {
  const stamp = Date.now();
  const fieldLabel = `Review note ${stamp}`;

  await page.goto("/w/demo/p/DEMO/settings?tab=fields");
  await page.waitForLoadState("networkidle");
  await page.locator("#new-field-label").fill(fieldLabel);
  // Only required fields are offered in the create dialog; optional ones are set on the ticket.
  await page.locator("#new-field-required").check();
  await page.getByRole("button", { name: "Add field" }).click();
  await expect(page.getByText("Field created")).toBeVisible();

  // Create an ticket with the custom field filled in the dialog.
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("c");
  const dialog = page.getByRole("dialog", { name: /New ticket in/ });
  try {
    await dialog.waitFor({ state: "visible", timeout: 8_000 });
  } catch {
    await page
      .getByRole("button", { name: /\+ Create/ })
      .first()
      .click();
    await dialog.waitFor({ state: "visible" });
  }
  await dialog.getByLabel("Summary").fill(`Field probe ${stamp}`);
  await dialog.getByLabel(fieldLabel).fill("ship it");
  await dialog.getByRole("button", { name: "Create ticket" }).click();
  await dialog.waitFor({ state: "hidden" });
  const toast = page.getByText(/DEMO-\d+ created/);
  await expect(toast).toBeVisible();
  const key = (await toast.textContent())?.match(/DEMO-\d+/)?.[0];
  expect(key).toBeTruthy();

  // The value shows in the ticket fields column and can be edited there.
  await page.goto(`/w/demo/tickets/${key}`);
  await page.waitForLoadState("networkidle");
  const input = page.getByLabel(fieldLabel);
  await expect(input).toHaveValue("ship it");
  await input.fill("ship it later");
  await input.blur();
  await page.waitForTimeout(1_000);
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel(fieldLabel)).toHaveValue("ship it later", { timeout: 10_000 });

  // Leave the project as it was: a required field would block every later
  // create-dialog test in this shared database.
  await page.goto("/w/demo/p/DEMO/settings?tab=fields");
  await page.waitForLoadState("networkidle");
  const row = page.locator(`input[value="${fieldLabel}"]`).locator("..");
  await row.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByText("Field archived")).toBeVisible();
});

test("D12: a release created in settings can be assigned to an ticket and shows on the roadmap", async ({ page }) => {
  const stamp = Date.now();
  const releaseName = `v9.${stamp % 1000} Launch`;

  await page.goto("/w/demo/p/DEMO/settings?tab=releases");
  await page.waitForLoadState("networkidle");
  await page.locator("#new-release-name").fill(releaseName);
  await page.locator("#new-release-start").fill("2027-01-05");
  await page.locator("#new-release-date").fill("2027-02-01");
  await page.getByRole("button", { name: "Add release" }).click();
  await expect(page.getByText("Release created")).toBeVisible();

  // Create an ticket and assign the release from the fields column.
  const summary = `Release probe ${stamp}`;
  await page.goto("/w/demo/p/DEMO/board");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("c");
  const dialog = page.getByRole("dialog", { name: /New ticket in/ });
  try {
    await dialog.waitFor({ state: "visible", timeout: 8_000 });
  } catch {
    await page
      .getByRole("button", { name: /\+ Create/ })
      .first()
      .click();
    await dialog.waitFor({ state: "visible" });
  }
  await dialog.getByLabel("Summary").fill(summary);
  await dialog.getByRole("button", { name: "Create ticket" }).click();
  await dialog.waitFor({ state: "hidden" });
  const toast = page.getByText(/DEMO-\d+ created/);
  await expect(toast).toBeVisible();
  const key = (await toast.textContent())?.match(/DEMO-\d+/)?.[0];
  expect(key).toBeTruthy();

  await page.goto(`/w/demo/tickets/${key}`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /^Release:/ }).click();
  await page.getByRole("menuitemradio", { name: releaseName }).click();
  await expect(page.getByRole("button", { name: new RegExp(`^Release: ${releaseName}`) })).toBeVisible({ timeout: 10_000 });

  // The roadmap plots the release bar with its ticket count.
  await page.goto("/w/demo/p/DEMO/roadmap");
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(releaseName).first()).toBeVisible();
});
