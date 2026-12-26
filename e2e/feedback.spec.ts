import { expect, test } from "playwright/test";
import sharp from "sharp";
import { gotoReady, signIn } from "./helpers";

/** Post with a photo, vote, reply and delete, from the avatar menu to the board. Needs object storage. */
test("a signed-in user posts feedback with a photo, votes, replies and deletes it", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL ?? "http://localhost:4000");
  const title = `Board drag is slow ${Date.now()}`;

  await gotoReady(page, "/account/profile");
  await page.getByRole("button", { name: /^Account/ }).click();
  await page.getByRole("menuitem", { name: "Feedback" }).click();
  await expect(page).toHaveURL(/\/feedback$/);
  await expect(page.getByText("Do not share private or confidential data")).toBeVisible();

  await page.getByRole("button", { name: "New post" }).click();
  await page.getByRole("textbox", { name: "Title", exact: true }).fill(title);
  await page.getByRole("textbox", { name: "Description" }).fill("See https://example.test/trace for details.");
  const photo = await sharp({ create: { width: 64, height: 48, channels: 3, background: "#0f766e" } })
    .png()
    .toBuffer();
  await page
    .getByRole("form", { name: "New post" })
    .locator('input[type="file"]')
    .setInputFiles({ name: "trace.png", mimeType: "image/png", buffer: photo });
  await expect(page.getByRole("button", { name: /^Remove trace/ })).toBeVisible();
  await page.getByRole("button", { name: "Post", exact: true }).click();

  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByRole("link", { name: "https://example.test/trace" })).toBeVisible();
  await page.getByRole("button", { name: /^View trace/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");

  const vote = page.getByRole("button", { name: new RegExp(`Upvote: ${title}`) });
  await vote.click();
  await expect(page.getByRole("button", { name: new RegExp(`Remove upvote: ${title} \\(1 vote\\)`) })).toBeVisible();

  await page.getByRole("textbox", { name: "Write a reply" }).fill("Same here.");
  await page.getByRole("button", { name: "Reply", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Replies (1)" })).toBeVisible();

  await page.getByRole("button", { name: "Delete post" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page).toHaveURL(/\/feedback$/);
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);
});
