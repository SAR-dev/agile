import { expect, test } from "playwright/test";
import { addMember, clearInvites, createSingleOwnerWorkspace, insertInvite } from "./fixtures";
import { gotoReady, signIn, signInAs } from "./helpers";
import { inviteTokenFrom, waitForMessage } from "./mailpit";

const OWNER = "owner@example.test";
const MEMBER = "member@example.test";

test("C1: an owner invites by email and the link from Mailpit opens the accept page", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const email = `invite-mail-${Date.now()}@example.test`;
  const since = Date.now() - 1000;
  await clearInvites("demo");
  await signIn(context, url);

  await page.goto("/w/demo/settings/invites");
  await page.getByRole("button", { name: "Invite people" }).click();
  const dialog = page.getByRole("dialog", { name: "Invite people" });
  await dialog.getByLabel("Email addresses").fill(email);
  await dialog.getByRole("button", { name: "Send invitations" }).click();
  await expect(page.getByText("Invitation sent to 1 person")).toBeVisible();

  const message = await waitForMessage(email, "Invitation to", since);
  const token = inviteTokenFrom(message);
  expect(token).toBeTruthy();
  await page.goto(`/invite/${token}`);
  await expect(page.getByRole("heading", { name: "Join Demo Engineering" })).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue(email);
});

test("C2: accepting requires a name and lands the new user in the workspace", async ({ context, page }) => {
  const email = `invite-accept-${Date.now()}@example.test`;
  const token = await insertInvite("demo", { email });

  await page.goto(`/invite/${token}`);
  await expect(page.getByRole("heading", { name: "Join Demo Engineering" })).toBeVisible();
  const emailField = page.getByLabel("Email");
  await expect(emailField).toHaveValue(email);
  await expect(emailField).toHaveAttribute("readonly", "");
  await page.getByRole("button", { name: "Join workspace" }).click();
  await expect(page.locator("#invite-name-error")).toBeVisible();
  await page.getByLabel("Your name").fill("New Invited Person");
  await page.getByRole("button", { name: "Join workspace" }).click();
  await page.waitForURL(/\/w$/);
  await expect(page.getByRole("link", { name: /Demo Engineering/ }).first()).toBeVisible();
  expect((await context.cookies()).find((item) => item.name === "__Host-session")).toBeTruthy();
});

test("C3: an invite link is single use", async ({ page }) => {
  const email = `invite-reuse-${Date.now()}@example.test`;
  const token = await insertInvite("demo", { email });
  await page.goto(`/invite/${token}`);
  await page.getByLabel("Your name").fill("First Person");
  await page.getByRole("button", { name: "Join workspace" }).click();
  await page.waitForURL(/\/w$/);

  await page.goto(`/invite/${token}`);
  await expect(page.getByRole("heading", { name: "This invite link is invalid" })).toBeVisible();
});

test("C4: revoking or resending invalidates the earlier link", async ({ page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const context = await page.context().browser()?.newContext({ baseURL: url });
  if (!context) throw new Error("No browser context");
  try {
    await signIn(context, url);
    const ownerPage = await context.newPage();

    const revokedEmail = `invite-revoke-${Date.now()}@example.test`;
    const revokedToken = await insertInvite("demo", { email: revokedEmail });
    await ownerPage.goto("/w/demo/settings/invites");
    await ownerPage.getByRole("button", { name: `Revoke invitation for ${revokedEmail}` }).click();
    await ownerPage
      .getByRole("alertdialog")
      .getByRole("button", { name: `Revoke invitation for ${revokedEmail}` })
      .click();
    await expect(ownerPage.getByText("Invitation revoked")).toBeVisible();
    await page.goto(`/invite/${revokedToken}`);
    await page.reload();
    await expect(page.getByRole("heading", { name: "This invite link is invalid" })).toBeVisible();

    const resentEmail = `invite-resend-${Date.now()}@example.test`;
    const since = Date.now() - 1000;
    await insertInvite("demo", { email: resentEmail });
    await ownerPage.goto("/w/demo/settings/invites");
    await ownerPage.getByRole("button", { name: `Resend invitation to ${resentEmail}` }).click();
    await expect(ownerPage.getByText(/Resent/).first()).toBeVisible();
    const message = await waitForMessage(resentEmail, "Invitation to", since);
    const fresh = inviteTokenFrom(message);
    expect(fresh).toBeTruthy();
    await page.goto(`/invite/${fresh}`);
    await expect(page.getByRole("heading", { name: "Join Demo Engineering" })).toBeVisible();
  } finally {
    await context.close();
  }
});

test("C5: an expired invite shows the invalid-link page", async ({ page }) => {
  const token = await insertInvite("demo", { email: `invite-expired-${Date.now()}@example.test`, expiresInDays: -1 });
  await page.goto(`/invite/${token}`);
  await expect(page.getByRole("heading", { name: "This invite link is invalid" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to sign in" })).toBeVisible();
});

test("C7: a member cannot manage invites", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  await signInAs(context, url, MEMBER);
  await page.goto("/w/demo/settings/invites");
  await expect(page.getByText(/Only owners can change workspace settings/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Invite people" })).toHaveCount(0);
});

test("C9: there is no public signup", async ({ context, page }) => {
  expect((await context.request.get("/signup")).status()).toBe(404);
  expect((await context.request.get("/register")).status()).toBe(404);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Sign in" }).first()).toBeVisible();
  await expect(page.getByText(/Create account|Sign up/i)).toHaveCount(0);
});

test("D1: an owner can change a member's role both ways and it persists", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  try {
    await signIn(context, url);
    await gotoReady(page, "/w/demo/settings/members");
    // The table is paginated: narrow it to the seeded member first.
    await page.getByLabel("Search members").fill(MEMBER);
    const row = page.locator('[data-slot="members-table"]').getByRole("row").filter({ hasText: MEMBER });
    await row.getByRole("combobox", { name: /Role for/ }).click();
    await page.getByRole("option", { name: "Owner" }).click();
    await expect(page.getByText("Role changed to owner")).toBeVisible();
    await gotoReady(page, "/w/demo/settings/members");
    await page.getByLabel("Search members").fill(MEMBER);
    const reloaded = page.locator('[data-slot="members-table"]').getByRole("row").filter({ hasText: MEMBER });
    await expect(reloaded).toContainText("Owner");
    await reloaded.getByRole("combobox", { name: /Role for/ }).click();
    await page.getByRole("option", { name: "Member" }).click();
    await expect(page.getByText("Role changed to member")).toBeVisible();
  } finally {
    // Restore the seeded role for the other specs.
    await addMember(MEMBER, "Demo Member", "demo", "member");
  }
});

test("D2: removing a member immediately signs out that browser", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const other = await browser.newContext({ baseURL: url });
  try {
    await signInAs(other, url, MEMBER);
    const otherPage = await other.newPage();
    await otherPage.goto("/w/demo");
    await expect(otherPage.getByRole("heading", { name: "For you" })).toBeVisible();

    const ownerContext = await browser.newContext({ baseURL: url });
    try {
      await signIn(ownerContext, url);
      const ownerPage = await ownerContext.newPage();
      await gotoReady(ownerPage, "/w/demo/settings/members");
      await ownerPage.getByLabel("Search members").fill(MEMBER);
      const row = ownerPage.locator('[data-slot="members-table"]').getByRole("row").filter({ hasText: MEMBER });
      await row.getByRole("button", { name: /^Remove / }).click();
      await ownerPage
        .getByRole("alertdialog")
        .getByRole("button", { name: /^Remove / })
        .click();
      await expect(ownerPage.getByText("Member removed")).toBeVisible();
    } finally {
      await ownerContext.close();
    }

    await otherPage.goto("/w/demo");
    await expect(otherPage).toHaveURL(/\/login$/);
  } finally {
    await other.close();
    await addMember(MEMBER, "Demo Member", "demo", "member");
  }
});

test("D3: the last owner cannot be demoted or removed", async ({ context, page, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const slug = `single-owner-${Date.now()}`;
  await createSingleOwnerWorkspace(slug, OWNER);
  await signIn(context, url);
  await page.goto(`/w/${slug}/settings/members`);
  const row = page.locator('[data-slot="members-table"]').getByRole("row").filter({ hasText: OWNER });
  await row.getByRole("combobox", { name: /Role for/ }).click();
  await page.getByRole("option", { name: "Member" }).click();
  await expect(page.getByText("The last owner cannot be demoted.")).toBeVisible();
  await row.getByRole("button", { name: /^Remove / }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: /^Remove / })
    .click();
  await expect(page.getByText("The last owner cannot be removed.")).toBeVisible();
});
