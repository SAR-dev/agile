import { expect, test } from "playwright/test";
import { archiveWorkspace, createAttachment, createPlainUser, createSingleOwnerWorkspace } from "./fixtures";
import { createForeignMember, signInAs } from "./helpers";

test("E8: attachment downloads are authenticated and workspace-scoped", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const id = await createAttachment("demo", "owner@example.test", `isolation-${Date.now()}.txt`);
  const path = `/api/attachments/${id}/download`;

  const anonymous = await browser.newContext({ baseURL: url });
  try {
    const response = await anonymous.request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(401);
    expect((await response.json()).error.message).toBe("Sign in required");
  } finally {
    await anonymous.close();
  }

  const outsiderEmail = `outsider-attach-${Date.now()}@example.test`;
  await createForeignMember(outsiderEmail);
  const outsider = await browser.newContext({ baseURL: url });
  try {
    await signInAs(outsider, url, outsiderEmail);
    const response = await outsider.request.get(path, { maxRedirects: 0 });
    // Outsiders get "not found", never "forbidden": the workspace's existence stays hidden.
    expect(response.status()).toBe(404);
  } finally {
    await outsider.close();
  }

  const member = await browser.newContext({ baseURL: url });
  try {
    await signInAs(member, url, "member@example.test");
    const response = await member.request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(302);
    const location = response.headers().location;
    expect(location).toContain("X-Amz-Signature");
    // Presigned downloads are short-lived (five minutes).
    expect(location).toMatch(/X-Amz-Expires=300/);
  } finally {
    await member.close();
  }
});

test("I6/K8: archiving a workspace removes access through data APIs, not just pages", async ({ browser, baseURL }) => {
  const url = baseURL ?? "http://localhost:4000";
  const slug = `archived-api-${Date.now()}`;
  const owner = `archived-owner-${Date.now()}@example.test`;
  await createPlainUser(owner, "Archived Owner");
  await createSingleOwnerWorkspace(slug, owner);
  const id = await createAttachment(slug, owner, `archived-${Date.now()}.txt`);

  const context = await browser.newContext({ baseURL: url });
  try {
    await signInAs(context, url, owner);
    const before = await context.request.get(`/api/attachments/${id}/download`, { maxRedirects: 0 });
    expect(before.status()).toBe(302);

    const page = await context.newPage();
    await page.goto(`/w/${slug}`);
    await expect(page.getByRole("heading", { name: "For you" })).toBeVisible();

    await archiveWorkspace(slug, true);
    const after = await context.request.get(`/api/attachments/${id}/download`, { maxRedirects: 0 });
    expect(after.status()).toBe(404);
    await page.goto(`/w/${slug}`);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

    await archiveWorkspace(slug, false);
    expect((await context.request.get(`/api/attachments/${id}/download`, { maxRedirects: 0 })).status()).toBe(302);
  } finally {
    await context.close();
  }
});
