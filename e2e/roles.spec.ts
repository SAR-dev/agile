import { expect, test } from "playwright/test";
import { addMember } from "./fixtures";
import {
  createForeignMember,
  createSystemAdmin,
  createWorkspaceWithoutMembership,
  setWikiAccess,
  signInAs,
  signInAsAdmin,
} from "./helpers";

/**
 * Role coverage: workspace owner/member/outsider and wiki space access.
 * The seeded demo workspace supplies owner@example.test, member@example.test
 * and viewer@example.test; the outsider belongs to another workspace.
 */

test("an owner manages workspace settings and the wiki space", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  await signInAs(context, url, "owner@example.test");

  await page.goto("/w/demo/settings/members");
  await expect(page.getByRole("link", { name: "Invite people" })).toBeVisible();
  await expect(page.getByText(/Only owners can change workspace settings/)).toHaveCount(0);

  await page.goto("/w/demo/wiki/DOCS/settings");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Space settings" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue("Documentation");
});

test("a member can work on issues but cannot change workspace settings", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  await signInAs(context, url, "member@example.test");

  await page.goto("/w/demo/issues/DEMO-1");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("button", { name: /^Status:/ }).first()).toBeVisible();
  await page.getByLabel("Write a comment").fill(`member comment ${Date.now()}`);
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText(/member comment \d+/).last()).toBeVisible();

  await page.goto("/w/demo/settings/members");
  await expect(page.getByText(/Only owners can change workspace settings/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Invite people" })).toHaveCount(0);
});

test("a member with view-only space access can read but not edit a page", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  await setWikiAccess("member@example.test", "view");
  await signInAs(context, url, "member@example.test");

  await page.goto("/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071");
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Welcome to the demo wiki.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit", exact: true })).toHaveCount(0);
});

test("a user denied space access cannot open its pages but can still use issues", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  await setWikiAccess("viewer@example.test", "none");
  await signInAs(context, url, "viewer@example.test");

  const denied = await page.goto("/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071");
  // The page streams its not-found UI inside a 200 shell (unlike /admin, which
  // returns a real 404); assert both the status and the exact denied state.
  expect(denied?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

  await page.goto("/w/demo/p/DEMO/issues");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("table")).toBeVisible();
});

test("a system admin without membership has no tenant access (two-plane model)", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `sysadmin-${Date.now()}@example.test`;
  const slug = `unowned-${Date.now()}`;
  const secret = await createSystemAdmin(email);
  await createWorkspaceWithoutMembership(slug);
  await signInAsAdmin(context, url, email, secret);

  // The picker lists memberships only: no workspaces, but the system-plane
  // link remains (docs/system-admin.md).
  await page.goto("/w");
  await expect(page.getByRole("link", { name: /System admin overview/ })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(slug) })).toHaveCount(0);

  await page.goto("/w/demo");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

  await page.goto(`/w/${slug}`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("two-plane: a system admin who is a workspace member gets member rights only", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `member-admin-${Date.now()}@example.test`;
  const secret = await createSystemAdmin(email);
  await addMember(email, "Member Admin", "demo", "member");
  await signInAsAdmin(context, url, email, secret);

  // Workspace picker lists the membership; the admin plane stays available.
  await page.goto("/w");
  await expect(page.getByRole("link", { name: /Demo Workspace/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /System admin overview/ })).toBeVisible();

  // Tenant access is exactly a member's: workspace settings are read-only...
  await page.goto("/w/demo/settings/members");
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(/Only owners can change workspace settings/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Invite people" })).toHaveCount(0);

  // ...and the admin plane still opens (system_role only gates /admin).
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: /Page not found/ })).toHaveCount(0);
});

test("a member cannot open the admin overview", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  await signInAs(context, url, "member@example.test");
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("an outsider from another workspace cannot see the demo workspace", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `outsider-${Date.now()}@example.test`;
  await createForeignMember(email);
  await signInAs(context, url, email);

  await page.goto("/w/demo");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

  await page.goto("/w");
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Demo Workspace")).toHaveCount(0);
});
